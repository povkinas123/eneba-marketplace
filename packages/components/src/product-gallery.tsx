"use client";

import { useState } from "react";
import { cn } from "./cn";

export type GalleryImage = {
  url: string;
  alt: string;
};

export type ProductGalleryProps = {
  images: readonly GalleryImage[];
  label: string;
  className?: string;
};

export function ProductGallery({
  images,
  label,
  className,
}: ProductGalleryProps) {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const image = images[selectedIndex] ?? images[0];
  const [failedUrl, setFailedUrl] = useState<string>();

  return (
    <figure className={cn("min-w-0", className)} aria-label={label}>
      <div className="grid aspect-[4/3] overflow-hidden rounded-card border border-border bg-surface-raised">
        {image && image.url !== failedUrl ? (
          <img
            src={image.url}
            alt={image.alt}
            decoding="async"
            className="size-full min-h-0 min-w-0 object-contain"
            onError={() => {
              setFailedUrl(image.url);
            }}
          />
        ) : (
          <div className="grid place-items-center bg-linear-to-br from-accent to-surface-raised p-4 text-center text-label text-foreground">
            Artwork unavailable
          </div>
        )}
      </div>
      {images.length > 1 && (
        <ul className="mt-3 flex flex-wrap gap-2" aria-label="Gallery images">
          {images.map((thumbnail, index) => (
            <li key={`${String(index)}:${thumbnail.url}`}>
              <button
                type="button"
                aria-label={`View ${thumbnail.alt || `image ${String(index + 1)}`}`}
                aria-pressed={image === thumbnail}
                onClick={() => {
                  setSelectedIndex(index);
                }}
                className="aspect-[4/3] w-20 overflow-hidden rounded-control border-2 border-control bg-surface-raised hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus aria-pressed:border-primary sm:w-24"
              >
                <img
                  src={thumbnail.url}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  className="size-full object-cover"
                />
              </button>
            </li>
          ))}
        </ul>
      )}
    </figure>
  );
}
