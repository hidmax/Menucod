declare module "libheif-js/wasm-bundle.js" {
  type HeifContext = { $$: { ptr: number } };
  type HeifHandle = { code?: undefined };
  type HeifError = { code: object; subcode: object };
  type Channel = { id: object; data: Uint8Array; stride: number; width: number; height: number };
  type Decoded = { image: object; channels: Channel[] };

  const libheif: {
    ready: Promise<unknown>;
    heif_error_code: { heif_error_Ok: object };
    heif_suberror_Security_limit_exceeded: object;
    heif_colorspace: { heif_colorspace_RGB: object };
    heif_chroma: { heif_chroma_interleaved_RGBA: object };
    heif_channel: { heif_channel_interleaved: object };
    heif_context_alloc(): HeifContext | null;
    heif_context_free(context: HeifContext): void;
    heif_context_set_maximum_image_size_limit(pointer: number, maxWidth: number): void;
    heif_context_read_from_memory(context: HeifContext, buffer: Buffer): HeifError;
    heif_js_context_get_primary_image_handle(context: HeifContext): HeifHandle | HeifError | null;
    heif_image_handle_get_width(handle: HeifHandle): number;
    heif_image_handle_get_height(handle: HeifHandle): number;
    heif_image_handle_release(handle: HeifHandle): void;
    heif_js_decode_image2(
      handle: HeifHandle,
      colorspace: object,
      chroma: object,
    ): Promise<Decoded | HeifError | null>;
    heif_image_release(image: object): void;
  };
  export default libheif;
}
