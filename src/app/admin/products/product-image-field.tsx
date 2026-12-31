"use client";

import Image from "next/image";
import { upload } from "@vercel/blob/client";
import Cropper, { type Area, type Point } from "react-easy-crop";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const MAX_SOURCE_SIZE = 10 * 1024 * 1024;
const MAX_OUTPUT_DIMENSION = 1200;
const PHOTO_RATIO = 4 / 3;

type DecodedImage = {
  image: CanvasImageSource;
  width: number;
  height: number;
  close: () => void;
};

/** Decode with the phone photo's EXIF rotation applied, so a portrait shot
 *  does not come out sideways. Older browsers fall back to a plain decode,
 *  then to an <img> element (which also honours orientation). */
async function decodeImage(file: File): Promise<DecodedImage> {
  try {
    const bitmap = await createImageBitmap(file, {
      imageOrientation: "from-image",
    } as ImageBitmapOptions);
    return {
      image: bitmap,
      width: bitmap.width,
      height: bitmap.height,
      close: () => bitmap.close(),
    };
  } catch {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        image: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        close: () => bitmap.close(),
      };
    } catch {
      const objectUrl = URL.createObjectURL(file);
      const element = await new Promise<HTMLImageElement>((resolve, reject) => {
        const image = new window.Image();
        image.onload = () => resolve(image);
        image.onerror = () => reject(new Error("The photo could not be opened."));
        image.src = objectUrl;
      });
      return {
        image: element,
        width: element.naturalWidth,
        height: element.naturalHeight,
        close: () => URL.revokeObjectURL(objectUrl),
      };
    }
  }
}

/** The centred 4:3 rectangle, so the tile never shows a letterboxed photo. */
function centerCrop(width: number, height: number): Area {
  let cropWidth = width;
  let cropHeight = height;
  if (width / height > PHOTO_RATIO) {
    cropWidth = Math.round(height * PHOTO_RATIO);
  } else {
    cropHeight = Math.round(width / PHOTO_RATIO);
  }
  return {
    x: Math.round((width - cropWidth) / 2),
    y: Math.round((height - cropHeight) / 2),
    width: cropWidth,
    height: cropHeight,
  };
}

async function cropToWebp(
  decoded: DecodedImage,
  area: Area
): Promise<Blob> {
  const scale = Math.min(
    1,
    MAX_OUTPUT_DIMENSION / Math.max(area.width, area.height)
  );
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(area.width * scale));
  canvas.height = Math.max(1, Math.round(area.height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Your browser could not prepare this image.");
  context.drawImage(
    decoded.image,
    area.x,
    area.y,
    area.width,
    area.height,
    0,
    0,
    canvas.width,
    canvas.height
  );
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob || blob.type !== "image/webp") {
          reject(new Error("Your browser could not convert this image to WebP."));
          return;
        }
        resolve(blob);
      },
      "image/webp",
      0.8
    );
  });
}

function canPreviewImage(value: string): boolean {
  if (value.startsWith("/products/")) return true;
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      /^[a-z0-9-]+\.public\.blob\.vercel-storage\.com$/.test(url.hostname)
    );
  } catch {
    return false;
  }
}

function uploadErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  const lower = message.toLowerCase();
  if (
    lower.includes("503") ||
    lower.includes("not configured") ||
    lower.includes("not set up") ||
    lower.includes("blob store")
  ) {
    return "Photo upload is not set up yet. Ask your developer to add the storage key in Vercel.";
  }
  return "The upload did not finish. Check your connection and try again.";
}

class UploadNotConfiguredError extends Error {}

/** Ask the upload route whether Blob is configured before spending time
 *  cropping a photo. A 400 means "configured, but that body was empty" — the
 *  real upload follows. A 503 means BLOB_READ_WRITE_TOKEN is missing. */
async function assertUploadConfigured(): Promise<void> {
  const response = await fetch("/api/admin/product-images", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{}",
  });
  if (response.status === 503) throw new UploadNotConfiguredError();
  if (response.status === 401) {
    throw new Error("Your session expired. Sign in again and retry.");
  }
}

export function ProductImageField({
  value,
  onChange,
  onUploadingChange,
  heading = false,
}: {
  value: string;
  onChange: (value: string) => void;
  onUploadingChange: (uploading: boolean) => void;
  /** The quick-add form has no fieldset legend, so it asks for a heading. */
  heading?: boolean;
}) {
  const captureInput = useRef<HTMLInputElement>(null);
  const galleryInput = useRef<HTMLInputElement>(null);
  const [lastFile, setLastFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [crop, setCrop] = useState<Point>({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [cropArea, setCropArea] = useState<Area | null>(null);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState("");
  const [error, setError] = useState("");

  useEffect(
    () => () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    },
    [previewUrl]
  );

  const onCropComplete = useCallback(
    (_croppedArea: Area, croppedAreaPixels: Area) => setCropArea(croppedAreaPixels),
    []
  );

  async function uploadPhoto(file: File, area?: Area) {
    setUploading(true);
    onUploadingChange(true);
    setError("");
    setStage("Preparing photo...");
    setProgress(12);

    const progressTimer = window.setInterval(() => {
      setProgress((current) => (current < 88 ? current + 4 : current));
    }, 260);

    let decoded: DecodedImage | null = null;
    try {
      await assertUploadConfigured();
      decoded = await decodeImage(file);
      const cropRectangle = area ?? centerCrop(decoded.width, decoded.height);
      setStage("Uploading photo...");
      const cropped = await cropToWebp(decoded, cropRectangle);
      decoded.close();
      decoded = null;

      const imageId = crypto.randomUUID();
      const result = await upload(
        `product-images/${imageId}.webp`,
        new File([cropped], `${imageId}.webp`, { type: "image/webp" }),
        {
          access: "public",
          contentType: "image/webp",
          handleUploadUrl: "/api/admin/product-images",
        }
      );
      setProgress(100);
      setStage("Photo added.");
      onChange(result.url);
      setAdjustOpen(false);
      if (captureInput.current) captureInput.current.value = "";
      if (galleryInput.current) galleryInput.current.value = "";
    } catch (uploadError) {
      if (uploadError instanceof UploadNotConfiguredError) {
        setError("Photo upload is not set up yet. Ask your developer to add the storage key in Vercel.");
      } else {
        setError(uploadErrorMessage(uploadError));
      }
    } finally {
      if (decoded) decoded.close();
      window.clearInterval(progressTimer);
      setUploading(false);
      onUploadingChange(false);
    }
  }

  function selectFile(selected: File | undefined) {
    setError("");
    setCropArea(null);
    if (!selected) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(selected.type)) {
      setError(
        "This photo type is not supported. Take the photo again or choose a JPG or PNG."
      );
      return;
    }
    if (selected.size > MAX_SOURCE_SIZE) {
      setError("This photo is too large (over 10 MB). Choose a smaller one.");
      return;
    }
    setLastFile(selected);
    setPreviewUrl((current) => {
      if (current) URL.revokeObjectURL(current);
      return URL.createObjectURL(selected);
    });
    setCrop({ x: 0, y: 0 });
    setZoom(1);
    // The owner asked for one tap: upload the centred crop immediately. The
    // "Adjust crop" link can re-open the cropper on the same photo afterwards.
    void uploadPhoto(selected);
  }

  function removePhoto() {
    setError("");
    onChange("");
    setLastFile(null);
    setAdjustOpen(false);
    if (captureInput.current) captureInput.current.value = "";
    if (galleryInput.current) galleryInput.current.value = "";
  }

  return (
    <div className="space-y-3">
      {heading ? <p className="text-base font-semibold text-ink">Photo</p> : null}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:gap-4">
        <div className="relative aspect-[4/3] w-36 shrink-0 overflow-hidden rounded-md border border-line bg-mist">
          {canPreviewImage(value) ? (
            <Image
              alt="Product photo"
              className="object-cover"
              fill
              sizes="144px"
              src={value}
              unoptimized
            />
          ) : (
            <span className="flex size-full items-center justify-center text-sm text-hush">
              No photo yet
            </span>
          )}
          {uploading ? (
            <span className="absolute inset-0 flex items-center justify-center bg-forest-deep/60 text-sm font-semibold text-white">
              {stage}
            </span>
          ) : null}
        </div>

        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-col gap-2 sm:flex-row">
            <button
              className="min-h-11 rounded-md bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-50"
              disabled={uploading}
              id="product-photo-take"
              onClick={() => captureInput.current?.click()}
              type="button"
            >
              Take photo
            </button>
            <button
              className="min-h-11 rounded-md border border-line bg-white px-4 text-sm font-semibold text-ink hover:bg-mist disabled:opacity-50"
              disabled={uploading}
              onClick={() => galleryInput.current?.click()}
              type="button"
            >
              Choose from gallery
            </button>
          </div>
          <p className="text-sm leading-6 text-hush">
            The photo is cropped to the shop tile and uploaded as soon as you
            choose it.
          </p>
          {value ? (
            <button
              className="min-h-11 text-sm font-semibold text-destructive underline underline-offset-4 disabled:opacity-50"
              disabled={uploading}
              onClick={removePhoto}
              type="button"
            >
              Remove photo
            </button>
          ) : null}
          {lastFile && !uploading ? (
            <button
              className="min-h-11 block text-sm font-semibold text-brand underline underline-offset-4"
              onClick={() => {
                setCropArea(null);
                setAdjustOpen((open) => !open);
              }}
              type="button"
            >
              {adjustOpen ? "Close crop" : "Adjust crop"}
            </button>
          ) : null}
        </div>
      </div>

      <input
        accept="image/*"
        capture="environment"
        className="sr-only"
        disabled={uploading}
        onChange={(event) => selectFile(event.target.files?.[0])}
        ref={captureInput}
        type="file"
      />
      <input
        accept="image/jpeg,image/png,image/webp"
        className="sr-only"
        disabled={uploading}
        onChange={(event) => selectFile(event.target.files?.[0])}
        ref={galleryInput}
        type="file"
      />

      {uploading ? (
        <div className="space-y-1" role="status" aria-live="polite">
          <div className="h-2 w-full overflow-hidden rounded-full bg-line">
            <div
              className="h-full rounded-full bg-brand transition-[width] duration-300"
              style={{ width: `${progress}%` }}
            />
          </div>
          <p className="text-sm text-hush">{stage}</p>
        </div>
      ) : null}

      {adjustOpen && previewUrl ? (
        <div className="space-y-3 rounded-md border border-line bg-mist p-3">
          <div className="relative h-72 overflow-hidden rounded-md bg-forest-deep">
            <Cropper
              aspect={PHOTO_RATIO}
              crop={crop}
              image={previewUrl}
              onCropChange={setCrop}
              onCropComplete={onCropComplete}
              onZoomChange={setZoom}
              zoom={zoom}
            />
          </div>
          <label className="block space-y-2 text-sm text-ink" htmlFor="product-image-zoom">
            Zoom
            <input
              className="block w-full accent-brand"
              id="product-image-zoom"
              max="3"
              min="1"
              onChange={(event) => setZoom(Number(event.target.value))}
              step="0.1"
              type="range"
              value={zoom}
            />
          </label>
          <Button
            disabled={uploading || !cropArea || !lastFile}
            onClick={() => lastFile && cropArea && void uploadPhoto(lastFile, cropArea)}
            type="button"
          >
            Use this crop
          </Button>
        </div>
      ) : null}

      <details className="rounded-md border border-line bg-white p-3">
        <summary className="cursor-pointer text-sm font-medium text-ink">
          Use an image path instead
        </summary>
        <div className="mt-3 space-y-2">
          <label className="block text-sm font-medium text-ink" htmlFor="product-image">
            Image path
          </label>
          <Input
            autoComplete="off"
            disabled={uploading}
            id="product-image"
            maxLength={240}
            onChange={(event) => onChange(event.target.value)}
            placeholder="/products/maize-flour.png"
            value={value}
          />
          <p className="text-sm leading-6 text-hush">
            Leave this alone unless you already have a picture in the shop&apos;s
            image folder.
          </p>
        </div>
      </details>

      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
