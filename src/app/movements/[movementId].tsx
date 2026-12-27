import { router, useLocalSearchParams } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import { useState } from "react";
import { isMovementId, type PhotoId } from "../../domain/program";
import { useTraining } from "../../state/training";
import { Choice } from "../../ui/choice";
import { MovementNote } from "../../ui/movement-note";
import { MovementPhoto } from "../../ui/movement-photos";
import { PeerCell, PeerRow } from "../../ui/peer";
import { BorderButton, PrimaryButton, Screen } from "../../ui/screen";
import { Stack } from "../../ui/stack";
import { Surface } from "../../ui/surface";
import { Text } from "../../ui/text";
import { deletePhoto, writePhoto } from "../../storage/photos";

export default function MovementScreen() {
  const params = useLocalSearchParams<{ movementId?: string | string[] }>();
  const rawId = one(params.movementId);
  const movementId = isMovementId(rawId) ? rawId : null;
  const {
    state,
    setMembership,
    movePhoto,
    removePhoto,
    preparePhoto,
    commitPhoto,
  } = useTraining();
  const movement = movementId
    ? (state.movements.find((item) => item.id === movementId) ?? null)
    : null;
  const [photoError, setPhotoError] = useState(false);
  const [adding, setAdding] = useState(false);

  if (!movement) {
    return (
      <Screen back>
        <Text role="largeTitle">找不到這個動作</Text>
      </Screen>
    );
  }
  const current = movement;

  async function pickPhoto() {
    if (adding) return;
    setAdding(true);
    try {
      const permission =
        await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) return;
      const picked = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
      });
      if (picked.canceled) return;
      const sourceUri = picked.assets[0]?.uri;
      if (!sourceUri) return;
      const drafted = preparePhoto({ movementId: current.id });
      if (!drafted.ok) return;
      try {
        await writePhoto(drafted.photoId, sourceUri);
      } catch {
        setPhotoError(true);
        return;
      }
      setPhotoError(false);
      commitPhoto({ movementId: current.id, photoId: drafted.photoId });
    } finally {
      setAdding(false);
    }
  }

  async function onDelete(photoId: PhotoId) {
    const result = removePhoto({ movementId: current.id, photoId });
    if (!result.ok) return;
    try {
      await deletePhoto(photoId);
    } catch {
      return;
    }
  }

  return (
    <Screen back avoidKeyboard>
      <Text role="largeTitle">{current.name}</Text>
      <MovementNote movementId={current.id} />
      {state.gyms.length === 0 ? (
        <Stack gap="sm">
          <Text role="body">還沒有健身房</Text>
          <BorderButton
            label="新增健身房"
            onPress={() => {
              router.push({ pathname: "/gyms" });
            }}
          />
        </Stack>
      ) : (
        <PeerRow>
          {state.gyms.map((gym) => {
            const member = current.gymIds.includes(gym.id);
            return (
              <PeerCell key={gym.id}>
                <Choice
                  label={gym.name}
                  selected={member}
                  onPress={() =>
                    setMembership({
                      movementId: current.id,
                      gymId: gym.id,
                      member: !member,
                    })
                  }
                  accessibilityLabel={gym.name}
                />
              </PeerCell>
            );
          })}
        </PeerRow>
      )}
      <PrimaryButton label="加入照片" onPress={() => void pickPhoto()} />
      {photoError ? <Text role="body">無法加入照片</Text> : null}
      {current.photoIds.length > 0 ? (
        <PeerRow testID="movement-photo-list">
          {current.photoIds.map((photoId, index) => (
            <PeerCell key={photoId}>
              <PhotoRow
                photoId={photoId}
                showUp={index > 0}
                showDown={index < current.photoIds.length - 1}
                onUp={() =>
                  movePhoto({
                    movementId: current.id,
                    photoId,
                    direction: "up",
                  })
                }
                onDown={() =>
                  movePhoto({
                    movementId: current.id,
                    photoId,
                    direction: "down",
                  })
                }
                onDelete={() => void onDelete(photoId)}
              />
            </PeerCell>
          ))}
        </PeerRow>
      ) : null}
    </Screen>
  );
}

function PhotoRow({
  photoId,
  showUp,
  showDown,
  onUp,
  onDown,
  onDelete,
}: {
  photoId: PhotoId;
  showUp: boolean;
  showDown: boolean;
  onUp: () => void;
  onDown: () => void;
  onDelete: () => void;
}) {
  return (
    <Surface>
      <MovementPhoto photoId={photoId} />
      {showUp ? <BorderButton label="上移" onPress={onUp} /> : null}
      {showDown ? <BorderButton label="下移" onPress={onDown} /> : null}
      <BorderButton label="刪除" onPress={onDelete} />
    </Surface>
  );
}

function one(value: string | string[] | undefined): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value[0] ?? "";
  return "";
}
