import cardDark from "@/public/badge/card-dark.webp";
import gloss from "@/public/badge/gloss.webp";
import hookDark from "@/public/badge/hook-dark.webp";
import weaveDark from "@/public/badge/weave-dark.webp";
import weaveLight from "@/public/badge/weave-light.webp";
import { ink, mono, paper, token } from "../theme";
import { picture, Strap } from "./strap";

/** https://jos-portfolio.vercel.app as a QR code: 29 rows of 29 dots, in hexadecimal. */
const QR =
  "1fd8007f 10451b41 1747bb5d 175f765d 1759d55d 1055e241 1fd5557f 1b4f00 1170f9f9 1b0e00ff f58e1c1 108b8db 9e58982 1abad45f 8ce101d 13144d23 16e5e9a2 1a2d04fb 2d5fdd5 50abf93 1de099f9 12ff11 1fd93f5d 10477b13 1757dff8 1747be81 174b660f 1047797b 1fd8090a";
const QR_SIZE = 29;
/** Whole pixels, and the four dots of white around it that readers look for. */
const DOT = 5;
const QR_PX = (QR_SIZE + 8) * DOT;

const W = 1080;
const H = 1920;
/** Pixels per millimetre, and where the card lies. */
const U = 12.6;
const LEFT = (W - 54 * U) / 2;
const TOP = 660;

export interface Visit {
  photo: HTMLCanvasElement | null;
  date: string;
  /** What was done, and how often. */
  rows: Array<[string, string]>;
}

/** The visitor pass as a picture, in the shape of a story. */
async function passImage({ photo, date, rows }: Visit): Promise<Blob> {
  const [plate, hook, shine, cloth, print] = await Promise.all(
    [cardDark, hookDark, gloss, weaveDark, weaveLight].map(({ src }) => picture(src))
  );
  await document.fonts.ready;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const pen = canvas.getContext("2d");
  if (!pen) throw new Error("2D context unavailable");

  const sans = token("--font-display", "sans-serif");
  const write = (
    text: string,
    x: number,
    y: number,
    size: number,
    { face = mono(), weight = 500, align = "left", alpha = 1, gap = 0.06 } = {}
  ) => {
    pen.font = `${weight} ${size * U}px ${face}`;
    if ("letterSpacing" in pen) pen.letterSpacing = `${size * U * gap}px`;
    pen.textAlign = align as CanvasTextAlign;
    pen.globalAlpha = alpha;
    pen.fillText(text, LEFT + x * U, TOP + y * U);
    pen.globalAlpha = 1;
  };

  pen.fillStyle = ink();
  pen.fillRect(0, 0, W, H);

  const strap = new Strap();
  strap.weave(cloth, print, "VISITOR");
  const end = TOP - 31.65 * U;
  const line = {
    x: Float32Array.from([W / 2, W / 2, W / 2, W / 2]),
    y: Float32Array.from([-40, end * 0.3, end * 0.65, end]),
    count: 4,
  };
  strap.draw(pen, line, 9.6 * U * 0.97, 0, 8 * U, 0.42);
  strap.draw(pen, line, 9.6 * U, 0);

  pen.save();
  pen.shadowColor = `rgb(${token("--shadow-tint", "8 8 6")} / 0.85)`;
  pen.shadowBlur = 90;
  pen.shadowOffsetY = 46;
  pen.drawImage(plate, LEFT, TOP, 54 * U, 85.6 * U);
  pen.restore();

  pen.textBaseline = "alphabetic";
  pen.fillStyle = paper();
  write("VISITOR", 3.6, 16.2, 6.4, { face: sans, weight: 600, gap: -0.02 });
  write(date, 50.4, 16.2, 2.5, { align: "right", alpha: 0.8 });

  const [px, py, pw, ph] = [LEFT + 3.6 * U, TOP + 19.4 * U, 46.8 * U, 24.4 * U];
  pen.fillStyle = ink();
  pen.fillRect(px, py, pw, ph);
  if (photo) {
    const { width, height } = photo;
    const tall = (width * ph) / pw;
    pen.drawImage(photo, 0, (height - tall) / 2, width, tall, px, py, pw, ph);
  }

  pen.fillStyle = paper();
  rows.forEach(([label, value], i) => {
    const y = 49.4 + i * 4.7;
    write(label, 3.6, y, 2.7, { alpha: 0.8 });
    write(value, 50.4, y, 2.7, { align: "right" });
  });

  const [qx, qy] = [Math.round(px), Math.round(TOP + 82 * U - QR_PX)];
  pen.fillStyle = paper();
  pen.fillRect(qx, qy, QR_PX, QR_PX);
  pen.fillStyle = ink();
  QR.split(" ").forEach((row, r) => {
    const bits = parseInt(row, 16).toString(2).padStart(QR_SIZE, "0");
    for (let c = 0; c < QR_SIZE; c++) {
      if (bits[c] === "1") {
        pen.fillRect(qx + (c + 4) * DOT, qy + (r + 4) * DOT, DOT, DOT);
      }
    }
  });
  pen.fillStyle = paper();
  write("SCAN IT AND MAKE", 20.9, 74, 2.5, { alpha: 0.8 });
  write("YOUR OWN BOOM", 20.9, 77.8, 2.5, { alpha: 0.8 });

  // The light on the plastic, inside the card only.
  pen.save();
  pen.beginPath();
  pen.roundRect(LEFT, TOP, 54 * U, 85.6 * U, 3.18 * U);
  pen.roundRect(W / 2 - 7 * U, TOP + 3.7 * U, 14 * U, 3.4 * U, 1.7 * U);
  pen.clip("evenodd");
  pen.globalAlpha = 0.5;
  pen.drawImage(shine, LEFT - 54 * U * 0.95, TOP - 40, 54 * U * 2.9, 85.6 * U * 1.12);
  pen.restore();
  pen.drawImage(hook, W / 2 - 11.5 * U, TOP - 35.5 * U, 23 * U, 45 * U);

  pen.textAlign = "center";
  pen.font = `500 34px ${mono()}`;
  if ("letterSpacing" in pen) pen.letterSpacing = "1px";
  pen.fillText("jos-portfolio.vercel.app", W / 2, H - 76);

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) =>
        blob ? resolve(blob) : reject(new Error("The pass could not be drawn")),
      "image/png"
    );
  });
}

/** Phones get their share sheet, where a picture can go to the gallery. */
export async function savePass(visit: Visit): Promise<void> {
  const blob = await passImage(visit);
  const file = new File([blob], "visitor-pass.png", { type: "image/png" });
  if (
    window.matchMedia("(hover: none)").matches &&
    navigator.canShare?.({ files: [file] })
  ) {
    try {
      await navigator.share({ files: [file] });
      return;
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
    }
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = file.name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}
