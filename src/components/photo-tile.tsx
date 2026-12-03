import Image from "next/image";
import { ImageOff } from "lucide-react";
import { cn } from "@/lib/format";
import type { Photo } from "@/lib/types";

export function PhotoTile({
  photo,
  className,
  showCaption = true,
}: {
  photo: Photo;
  className?: string;
  showCaption?: boolean;
}) {
  return (
    <figure className={cn("relative overflow-hidden rounded-xl bg-surface-2", className)}>
      {photo.url ? (
        <Image src={photo.url} alt={photo.caption || "Farm photo"} fill unoptimized sizes="400px" className="object-cover" />
      ) : (
        <div className="absolute inset-0 grid place-items-center">
          <ImageOff className="size-8 text-muted" />
        </div>
      )}
      {showCaption && photo.caption && (
        <figcaption className="absolute inset-x-0 bottom-0 bg-linear-to-t from-black/60 to-transparent px-2.5 pb-2 pt-6 text-xs leading-snug text-white">
          {photo.caption}
        </figcaption>
      )}
    </figure>
  );
}

// Grid of photos; real photos open full size in a new tab.
export function PhotoGallery({ photos, className }: { photos: Photo[]; className?: string }) {
  if (photos.length === 0) return null;
  return (
    <div className={cn("grid grid-cols-2 gap-2 sm:grid-cols-3", className)}>
      {photos.map((ph) =>
        ph.url ? (
          <a key={ph.id} href={ph.url} target="_blank" rel="noreferrer" className="block">
            <PhotoTile photo={ph} className="aspect-square" />
          </a>
        ) : (
          <PhotoTile key={ph.id} photo={ph} className="aspect-square" />
        ),
      )}
    </div>
  );
}
