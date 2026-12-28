import * as DocumentPicker from "expo-document-picker";
import { File, Paths } from "expo-file-system";
import { useRef, useState } from "react";
import { ScrollView, View } from "react-native";
import {
  parseRpManifest,
  type RpImportPlan,
  type RpManifest,
} from "../domain/rp-import";
import type { PhotoId } from "../domain/program";
import { useTraining } from "../state/training";
import { openRpBackup } from "../storage/rp-file";
import { readRpManifest, readRpPhoto } from "../storage/rp-zip";
import { writePhoto } from "../storage/photos";
import { importNotice, type ImportNotice } from "../ui/import-notice";
import { PrimaryButton, Screen } from "../ui/screen";
import { Stack } from "../ui/stack";
import { Surface } from "../ui/surface";
import { Text } from "../ui/text";
import { space } from "../ui/tokens";
import { useTheme } from "../ui/theme";

const reasonText = {
  skipped_kind: "這個種類不讀入",
  ambiguous: "對上多於一個種類",
  unmapped: "對不上種類",
  empty_name: "沒有名稱",
} satisfies Record<RpImportPlan["skipped"][number]["reason"], string>;

export default function ImportRp() {
  const { importRp, preparePhoto, commitPhoto } = useTraining();
  const theme = useTheme();
  const running = useRef(false);
  const [summary, setSummary] = useState<string | null>(null);
  const [lines, setLines] = useState<readonly string[]>([]);
  const [notice, setNotice] = useState<ImportNotice | null>(null);

  async function pick() {
    if (running.current) return;
    running.current = true;
    try {
      let picked;
      try {
        picked = await DocumentPicker.getDocumentAsync({
          type: [
            "application/zip",
            "application/x-zip-compressed",
            "application/octet-stream",
          ],
          copyToCacheDirectory: true,
          base64: false,
        });
      } catch {
        showFailure("unread");
        return;
      }
      if (picked.canceled) return;
      const uri = picked.assets[0]?.uri;
      if (!uri) {
        showFailure("unread");
        return;
      }
      try {
        await readBackup(uri);
      } catch {
        showFailure("unread");
      }
    } finally {
      running.current = false;
    }
  }

  function showFailure(failed: "unread" | "bad") {
    const body = failed === "unread" ? "讀不到這個檔案" : "這不是 RP 備份";
    setNotice({ title: "讀入失敗", body });
    setSummary(body);
    setLines([]);
  }

  async function readBackup(uri: string) {
    const opened = await openRpBackup(uri);
    try {
      const raw = readRpManifest(opened.reader);
      if (!raw) {
        showFailure("bad");
        return;
      }
      let manifest: RpManifest | null;
      try {
        const parsed: unknown = JSON.parse(new TextDecoder().decode(raw));
        manifest = parseRpManifest(parsed);
      } catch {
        showFailure("bad");
        return;
      }
      if (!manifest) {
        showFailure("bad");
        return;
      }
      const applied = importRp(manifest);
      if (!applied) {
        showFailure("unread");
        return;
      }
      const missedPhotos: string[] = [];
      for (const photo of applied.photos) {
        for (const fileName of photo.fileNames) {
          try {
            const bytes = readRpPhoto(opened.reader, fileName);
            if (!bytes) {
              missedPhotos.push(fileName);
              continue;
            }
            const drafted = preparePhoto({ movementId: photo.movementId });
            if (!drafted.ok) {
              missedPhotos.push(fileName);
              continue;
            }
            await stagePhoto(drafted.photoId, bytes);
            commitPhoto({
              movementId: photo.movementId,
              photoId: drafted.photoId,
            });
          } catch {
            missedPhotos.push(fileName);
          }
        }
      }
      const nextLines = [
        ...applied.skipped.map(
          (item) => `${item.name} ${reasonText[item.reason]}`,
        ),
        ...applied.gymsSkipped.map((item) => `健身房名稱不讀入：${item.name}`),
        ...missedPhotos.map((fileName) => `照片沒讀入：${fileName}`),
      ];
      const nextSummary = `讀入 ${String(applied.movementCount)} 個動作、${String(applied.gymCount)} 間健身房、${String(applied.logCount)} 筆紀錄。略過 ${String(nextLines.length)} 個。`;
      setSummary(nextSummary);
      setLines(nextLines);
      setNotice(
        importNotice({ failed: null, summary: nextSummary, lines: nextLines }),
      );
    } finally {
      opened.close();
    }
  }

  return (
    <View style={{ flex: 1 }}>
      <Screen back>
        <Stack gap="md">
          <Text role="largeTitle">讀入 RP 備份</Text>
          <Text role="body">
            選擇手機上的
            rp-fitness-backup.zip。這個畫面讀備份裡的動作、健身房、照片和訓練紀錄。
          </Text>
          <PrimaryButton label="選擇備份" onPress={() => void pick()} />
          {summary ? <Text role="body">{summary}</Text> : null}
          {lines.map((line, index) => (
            <Text key={`${String(index)}:${line}`} role="body">
              {line}
            </Text>
          ))}
        </Stack>
      </Screen>
      {notice ? (
        <View
          testID="rp-import-notice"
          style={{
            position: "absolute",
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
            justifyContent: "center",
            padding: space.md,
            backgroundColor: theme.color.canvas,
          }}
        >
          <Surface>
            <Text role="title" testID="rp-import-notice-title">
              {notice.title}
            </Text>
            <ScrollView style={{ flex: 1 }}>
              <Text role="body" testID="rp-import-notice-body">
                {notice.body}
              </Text>
            </ScrollView>
            <PrimaryButton
              label="知道了"
              testID="rp-import-notice-dismiss"
              onPress={() => {
                setNotice(null);
              }}
            />
          </Surface>
        </View>
      ) : null}
    </View>
  );
}

async function stagePhoto(photoId: PhotoId, bytes: Uint8Array): Promise<void> {
  const temp = new File(Paths.cache, `rp-import-${photoId}.jpg`);
  if (temp.exists) temp.delete();
  temp.create();
  try {
    await temp.write(bytes);
    await writePhoto(photoId, temp.uri);
  } finally {
    if (temp.exists) temp.delete();
  }
}
