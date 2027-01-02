import type { Polaroid, WrappedPerson } from "@/lib/wrapped/types";

const tint = (polaroid: Polaroid) => `var(--${polaroid.tone ?? "coral"}-t)`;

export function Avatar({ person, index, size = "md" }: { person: WrappedPerson; index: number; size?: "sm" | "md" | "lg" }) {
  const order = index === 0 ? "" : index === 1 ? " tw-av--b" : " tw-av--c";
  return <span className={`tw-av${order}${size === "md" ? "" : ` tw-av--${size}`}`}>{person.initial}</span>;
}

function Photo({ polaroid, src, className, style }: { polaroid: Polaroid; src: "url" | "smallUrl"; className?: string; style?: React.CSSProperties }) {
  return polaroid.photo ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img className={className} style={style} src={polaroid.photo[src]} alt={polaroid.alt} loading="lazy" draggable={false} />
  ) : (
    <span className={className ? `ph ${className}` : "ph"} style={style} role="img" aria-label={polaroid.alt} />
  );
}

export function PolaroidFigure({
  polaroid,
  width,
  tilt = 0,
  ratio = "3/4",
  style,
}: {
  polaroid: Polaroid;
  width: number;
  tilt?: number;
  ratio?: string;
  style?: React.CSSProperties;
}) {
  const vars = { "--w": `${width}px`, "--r": `${tilt}deg`, "--ratio": ratio, "--tint": tint(polaroid) } as React.CSSProperties;
  return (
    <figure className={polaroid.caption ? "tw-pol" : "tw-pol tw-pol--nocap"} style={{ ...vars, ...style }}>
      <Photo polaroid={polaroid} src={width < 200 ? "smallUrl" : "url"} />
      {polaroid.caption && <figcaption>{polaroid.caption}</figcaption>}
    </figure>
  );
}

export function PhotoTile({ polaroid, className }: { polaroid: Polaroid; className?: string }) {
  return <Photo polaroid={polaroid} src="smallUrl" className={className} style={{ "--tint": tint(polaroid) } as React.CSSProperties} />;
}
