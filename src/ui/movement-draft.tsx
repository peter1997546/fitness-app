import { router } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import { useRef, useState } from "react";
import {
  categoryLabel,
  type CategoryId,
  type GymId,
  type MovementId,
  type PhotoId,
} from "../domain/program";
import { useTraining } from "../state/training";
import { deletePhoto, writePhoto } from "../storage/photos";
import { Choice } from "./choice";
import { Field } from "./field";
import { PeerCell, PeerRow } from "./peer";
import { PhotoFrame } from "./photo-frame";
import { BorderButton, PrimaryButton, Screen } from "./screen";
import { Stack } from "./stack";
import { Surface } from "./surface";
import { Text } from "./text";

type StagedPhoto = {
  key: string;
  uri: string;
  photoId: PhotoId | null;
};

export function MovementDraft({
  categoryId,
  onCancel,
  onDone,
}: {
  categoryId: CategoryId;
  onCancel: () => void;
  onDone: () => void;
}) {
  const {
    program,
    state,
    addMovement,
    setMembership,
    preparePhoto,
    commitPhoto,
    removePhoto,
  } = useTraining();
  const [name, setName] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState(false);
  const [gymIds, setGymIds] = useState<GymId[]>([]);
  const [photos, setPhotos] = useState<StagedPhoto[]>([]);
  const createdId = useRef<MovementId | null>(null);
  const submitting = useRef(false);
  const picking = useRef(false);
  const photoCount = useRef(0);

  function toggleGym(gymId: GymId) {
    setGymIds((current) =>
      current.includes(gymId)
        ? current.filter((id) => id !== gymId)
        : [...current, gymId],
    );
  }

  async function pickPhoto() {
    if (picking.current || submitting.current) return;
    picking.current = true;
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
      photoCount.current += 1;
      const key = `staged-${String(photoCount.current)}`;
      setPhotos((current) => [
        ...current,
        { key, uri: sourceUri, photoId: null },
      ]);
    } finally {
      picking.current = false;
    }
  }

  async function removeStaged(photo: StagedPhoto) {
    if (submitting.current) return;
    const movementId = createdId.current;
    const photoId = photo.photoId;
    if (photoId && movementId) {
      const result = removePhoto({ movementId, photoId });
      if (!result.ok) return;
      await deletePhoto(photoId).catch(() => undefined);
    }
    setPhotos((current) => current.filter((item) => item.key !== photo.key));
  }

  function ensureMovement(): MovementId | null {
    if (createdId.current) return createdId.current;
    const result = addMovement({
      categoryId,
      name,
      gymId: gymIds[0] ?? null,
    });
    if (!result.ok) {
      setMessage(result.reason === "empty_name" ? "請輸入動作名稱" : null);
      return null;
    }
    createdId.current = result.movementId;
    return result.movementId;
  }

  function applyGymMembership(movementId: MovementId) {
    for (const gymId of gymIds) {
      setMembership({ movementId, gymId, member: true });
    }
    for (const gym of state.gyms) {
      if (gymIds.includes(gym.id)) continue;
      setMembership({ movementId, gymId: gym.id, member: false });
    }
  }

  async function saveStagedPhotos(movementId: MovementId): Promise<boolean> {
    setPhotoError(false);
    for (const photo of photos) {
      if (photo.photoId) continue;
      const drafted = preparePhoto({ movementId });
      if (!drafted.ok) {
        setPhotoError(true);
        return false;
      }
      try {
        await writePhoto(drafted.photoId, photo.uri);
      } catch {
        setPhotoError(true);
        return false;
      }
      commitPhoto({ movementId, photoId: drafted.photoId });
      const savedId = drafted.photoId;
      setPhotos((current) =>
        current.map((item) =>
          item.key === photo.key ? { ...item, photoId: savedId } : item,
        ),
      );
    }
    return true;
  }

  async function submit() {
    if (submitting.current) return;
    submitting.current = true;
    try {
      const movementId = ensureMovement();
      if (!movementId) return;
      setMessage(null);
      applyGymMembership(movementId);
      if (!(await saveStagedPhotos(movementId))) return;
      onDone();
    } finally {
      submitting.current = false;
    }
  }

  return (
    <Screen
      back={onCancel}
      avoidKeyboard
      dock={<PrimaryButton label="加入" onPress={() => void submit()} />}
    >
      <Text role="largeTitle">加入動作</Text>
      <Text role="body" tone="secondary">
        {categoryLabel(program, { categoryId })}
      </Text>
      <Stack gap="sm">
        <Field
          value={name}
          onChangeText={setName}
          onSubmitEditing={() => void submit()}
          placeholder="請輸入動作名稱"
        />
        {message ? <Text role="body">{message}</Text> : null}
      </Stack>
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
          {state.gyms.map((gym) => (
            <PeerCell key={gym.id}>
              <Choice
                label={gym.name}
                selected={gymIds.includes(gym.id)}
                onPress={() => {
                  toggleGym(gym.id);
                }}
                accessibilityLabel={gym.name}
              />
            </PeerCell>
          ))}
        </PeerRow>
      )}
      <BorderButton label="加入照片" onPress={() => void pickPhoto()} />
      {photoError ? <Text role="body">無法加入照片</Text> : null}
      {photos.length > 0 ? (
        <PeerRow testID="draft-photo-list">
          {photos.map((photo) => (
            <PeerCell key={photo.key}>
              <Surface testID={photo.key}>
                <PhotoFrame uri={photo.uri} />
                <BorderButton
                  label="刪除"
                  onPress={() => void removeStaged(photo)}
                />
              </Surface>
            </PeerCell>
          ))}
        </PeerRow>
      ) : null}
    </Screen>
  );
}
