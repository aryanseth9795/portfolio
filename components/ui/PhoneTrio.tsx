import Image from "next/image";

/**
 * Three app screens standing in 3D: one in front, two angled behind it.
 * They fan out when the card is hovered. CSS transforms rather than WebGL, so
 * the screens stay sharp and it costs nothing in either mode.
 */
export default function PhoneTrio({
  screens,
  color,
}: {
  /** Front, left, right. */
  screens: [string, string, string];
  color: string;
}) {
  return (
    <div
      className="phones"
      aria-hidden="true"
      style={{
        background: `radial-gradient(ellipse at 50% 60%, ${color}3d, transparent 68%)`,
      }}
    >
      {screens.map((src, i) => (
        <div key={src} className={`phone phone-${["front", "left", "right"][i]}`}>
          <Image src={src} alt="" fill sizes="230px" />
        </div>
      ))}
    </div>
  );
}
