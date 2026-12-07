import * as DocumentPicker from "expo-document-picker";
import { File, Paths } from "expo-file-system";
import { useRef, useState } from "react";
import { parseRpManifest, type RpImportPlan } from "../domain/rp-import";
import type { PhotoId } from "../domain/program";
import { useTraining } from "../state/training";
import { openRpBackup } from "../storage/rp-file";
import { readRpManifest, readRpPhoto } from "../storage/rp-zip";
import { writePhoto } from "../storage/photos";
import { PrimaryButton, Screen } from "../ui/screen";
import { Stack } from "../ui/stack";
import { Text } from "../ui/text";

const reasonText = {
  skipped_kind: "這個種類不讀入",
  ambiguous: "對上多於一個種類",
  unmapped: "對不上種類",
  name_too_long: "名稱太長",
  empty_name: "沒有名稱",
} satisfies Record<RpImportPlan["skipped"][number]["reason"], string>;

export default function ImportRp() {
  const { importRp, preparePhoto, commitPhoto } = useTraining();
  const running = useRef(false);
  const [summary, setSummary] = useState<string | null>(null);
  const [lines, setLines] = useState<readonly string[]>([]);

  async function pick() {
    if (running.current) return;
    running.current = true;
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        type: ["application/zip", "application/x-zip-compressed", "application/octet-stream"],
        copyToCacheDirectory: true,
        base64: false,
      });
      if (picked.canceled) return;
      const uri = picked.assets[0]?.uri;
      if (!uri) {
        showReadFailure();
        return;
      }
      await readBackup(uri);
    } catch {
      showReadFailure();
    } finally {
      running.current = false;
    }
  }

  function showReadFailure() {
    setSummary("讀不到這個檔案");
    setLines([]);
  }

  function showBadFile() {
    setSummary("這不是 RP 備份");
    setLines([]);
  }

  async function readBackup(uri: string) {
    const opened = openRpBackup(uri);
    try {
      const raw = readRpManifest(opened.reader);
      if (!raw) {
        showBadFile();
        return;
      }
      let manifest;
      try {
        manifest = parseRpManifest(JSON.parse(new TextDecoder().decode(raw)));
      } catch {
        showBadFile();
        return;
      }
      if (!manifest) {
        showBadFile();
        return;
      }
      const applied = importRp(manifest);
      if (!applied) {
        showReadFailure();
        return;
      }
      for (const photo of applied.photos) {
        for (const fileName of photo.fileNames) {
          try {
            const bytes = readRpPhoto(opened.reader, fileName);
            if (!bytes) continue;
            const drafted = preparePhoto({ movementId: photo.movementId });
            if (!drafted.ok) continue;
            await stagePhoto(drafted.photoId, bytes);
            commitPhoto({ movementId: photo.movementId, photoId: drafted.photoId });
          } catch {
            continue;
          }
        }
      }
      setSummary(
        `讀入 ${applied.movementCount} 個動作、${applied.gymCount} 間健身房。略過 ${applied.skipped.length} 個。`,
      );
      setLines([
        ...applied.skipped.map((item) => `${item.name} ${reasonText[item.reason]}`),
        ...applied.gymsSkipped.map((item) => `健身房名稱不讀入：${item.name}`),
      ]);
    } finally {
      opened.close();
    }
  }

  return (
    <Screen back>
      <Stack gap="md">
        <Text role="largeTitle">讀入 RP 備份</Text>
        <Text role="body">
          選擇手機上的 rp-fitness-backup.zip。這個畫面讀備份裡的動作、健身房和照片。
        </Text>
        <PrimaryButton label="選擇備份" onPress={() => void pick()} />
        {summary ? <Text role="body">{summary}</Text> : null}
        {lines.map((line, index) => (
          <Text key={`${index}:${line}`} role="body">
            {line}
          </Text>
        ))}
      </Stack>
    </Screen>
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
