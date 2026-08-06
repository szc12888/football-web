"use client";

import { useState } from "react";

const SIZE_MAP = {
  sm: { box: "h-8 w-8", text: "text-sm", dim: 32 },
  md: { box: "h-[52px] w-[52px]", text: "text-[22px]", dim: 52 },
  lg: { box: "h-20 w-20", text: "text-[32px]", dim: 80 },
} as const;

type PhotoAvatarSize = keyof typeof SIZE_MAP;

const GRADIENT =
  "linear-gradient(135deg, #34D399 0%, #1B8C3E 70%, #167030 100%)";

export function PhotoAvatar({
  name,
  photoUrl,
  size = "md",
}: {
  name: string;
  photoUrl?: string | null;
  size?: PhotoAvatarSize;
}) {
  const [imgError, setImgError] = useState(false);
  const [prevPhotoUrl, setPrevPhotoUrl] = useState(photoUrl);
  if (photoUrl !== prevPhotoUrl) {
    setPrevPhotoUrl(photoUrl);
    setImgError(false);
  }
  const { box, text, dim } = SIZE_MAP[size];

  if (photoUrl && !imgError) {
    return (
      // 相对路径/远程 URL 照片不经 next/image 优化（无 loader 配置），坏图由 onError 回退
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={photoUrl}
        alt=""
        width={dim}
        height={dim}
        onError={() => setImgError(true)}
        className={`flex-none rounded-full object-cover ${box}`}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className={`${box} ${text} flex flex-none select-none items-center justify-center rounded-full font-semibold text-white shadow-[inset_0_-2px_6px_rgba(0,0,0,0.14)]`}
      style={{ background: GRADIENT }}
    >
      {name.charAt(0)}
    </span>
  );
}
