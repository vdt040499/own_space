/** The provider's player. The URL is signed and expires, so never cache it. */
export function VideoPlayer({ src, title }: { src: string; title: string }) {
  return (
    <iframe
      src={src}
      title={title}
      loading="lazy"
      allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
      allowFullScreen
      // Bunny's "allowed domains" check reads the Referer of this request.
      referrerPolicy="strict-origin-when-cross-origin"
      className="aspect-video w-full rounded-md bg-black"
    />
  );
}
