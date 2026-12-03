declare module "esc-pos-encoder" {
  export default class EscPosEncoder {
    constructor(options?: Record<string, any>);
    initialize(): this;
    codepage(page: string): this;
    raw(data: number[]): this;
    align(alignment: "left" | "center" | "right"): this;
    image(element: any, width: number, height: number, algorithm?: string, threshold?: number): this;
    newline(): this;
    bold(enable?: boolean): this;
    text(value: string): this;
    cut(type?: "full" | "partial"): this;
    pulse(device?: number, on?: number, off?: number): this;
    encode(): Uint8Array;
  }
}
