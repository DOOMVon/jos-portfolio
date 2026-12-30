import { paper } from "../theme";

/** An offscreen canvas that keeps its size until told otherwise. */
export class Sheet {
  readonly canvas = document.createElement("canvas");
  readonly pen = this.canvas.getContext("2d");

  resize(width: number, height: number): void {
    if (this.canvas.width === width && this.canvas.height === height) return;
    this.canvas.width = width;
    this.canvas.height = height;
  }
}

/** Light of one colour, set through its alpha one pixel at a time. */
export class Bitmap extends Sheet {
  private data = new ImageData(1, 1);

  get alpha(): Uint8ClampedArray {
    return this.data.data;
  }

  resize(width: number, height: number): void {
    super.resize(width, height);
    this.data = new ImageData(width, height);
  }

  flush(colour = paper()): void {
    const { pen, canvas } = this;
    if (!pen) return;
    pen.putImageData(this.data, 0, 0);
    pen.globalCompositeOperation = "source-in";
    pen.fillStyle = colour;
    pen.fillRect(0, 0, canvas.width, canvas.height);
    pen.globalCompositeOperation = "source-over";
  }
}
