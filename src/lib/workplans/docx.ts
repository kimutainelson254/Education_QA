/**
 * Lightweight OOXML (.docx) inspector and text extractor built on Web Standard
 * DecompressionStream so it runs cleanly inside Cloudflare Workers and Node.js.
 */

const DOCX_MIME =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export { DOCX_MIME };

function readUint16LE(bytes: Uint8Array, off: number): number {
  return bytes[off] | (bytes[off + 1] << 8);
}

function readUint32LE(bytes: Uint8Array, off: number): number {
  return (
    (bytes[off] |
      (bytes[off + 1] << 8) |
      (bytes[off + 2] << 16) |
      (bytes[off + 3] << 24)) >>>
    0
  );
}

function findEndOfCentralDir(bytes: Uint8Array): number {
  const minOff = Math.max(0, bytes.length - 65558);
  for (let i = bytes.length - 22; i >= minOff; i--) {
    if (
      bytes[i] === 0x50 &&
      bytes[i + 1] === 0x4b &&
      bytes[i + 2] === 0x05 &&
      bytes[i + 3] === 0x06
    ) {
      return i;
    }
  }
  return -1;
}

async function inflateRawBytes(compressed: Uint8Array): Promise<Uint8Array> {
  const copy = new Uint8Array(compressed.length);
  copy.set(compressed);
  const ds = new DecompressionStream("deflate-raw");
  const writer = ds.writable.getWriter();
  await writer.write(copy);
  await writer.close();
  const ab = await new Response(ds.readable).arrayBuffer();
  return new Uint8Array(ab);
}

function decodeXmlEntities(xml: string): string {
  return xml
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

export function isZipMagic(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    (bytes[2] === 0x03 || bytes[2] === 0x05) &&
    (bytes[3] === 0x04 || bytes[3] === 0x06)
  );
}

export function detectWorkplanFileType(bytes: Uint8Array): {
  kind: "pdf" | "image" | "docx";
  mime: string;
  label: string;
} | null {
  // %PDF-
  if (
    bytes.length >= 5 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  ) {
    return { kind: "pdf", mime: "application/pdf", label: "Uploaded PDF" };
  }
  // PNG (89 50 4E 47)
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return { kind: "image", mime: "image/png", label: "Uploaded Image" };
  }
  // JPEG (FF D8 FF)
  if (
    bytes.length >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  ) {
    return { kind: "image", mime: "image/jpeg", label: "Uploaded Image" };
  }
  // WEBP (RIFF....WEBP)
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { kind: "image", mime: "image/webp", label: "Uploaded Image" };
  }
  // DOCX (ZIP archive)
  if (isZipMagic(bytes)) {
    return { kind: "docx", mime: DOCX_MIME, label: "Uploaded Document" };
  }
  return null;
}

export async function extractDocxText(bytes: Uint8Array): Promise<{
  ok: boolean;
  text: string;
  error?: string;
}> {
  if (!isZipMagic(bytes)) {
    return {
      ok: false,
      text: "",
      error: "The uploaded file does not have a valid Word (.docx / ZIP) header.",
    };
  }

  const eocdOff = findEndOfCentralDir(bytes);
  if (eocdOff < 0) {
    return {
      ok: false,
      text: "",
      error: "Could not read .docx archive directory.",
    };
  }

  const totalEntries = readUint16LE(bytes, eocdOff + 10);
  const cdOffset = readUint32LE(bytes, eocdOff + 16);
  const dec = new TextDecoder("utf-8", { fatal: false });

  let pos = cdOffset;
  for (let idx = 0; idx < totalEntries && pos + 46 <= bytes.length; idx++) {
    // Central directory header signature 0x02014b50
    if (readUint32LE(bytes, pos) !== 0x02014b50) break;

    const method = readUint16LE(bytes, pos + 10);
    const compSize = readUint32LE(bytes, pos + 20);
    const nameLen = readUint16LE(bytes, pos + 28);
    const extraLen = readUint16LE(bytes, pos + 30);
    const commentLen = readUint16LE(bytes, pos + 32);
    const localOff = readUint32LE(bytes, pos + 42);
    const fileName = dec.decode(bytes.subarray(pos + 46, pos + 46 + nameLen));

    pos += 46 + nameLen + extraLen + commentLen;

    if (fileName !== "word/document.xml") continue;

    if (localOff + 30 > bytes.length || readUint32LE(bytes, localOff) !== 0x04034b50) {
      return { ok: false, text: "", error: "Corrupted word/document.xml entry." };
    }
    const localNameLen = readUint16LE(bytes, localOff + 26);
    const localExtraLen = readUint16LE(bytes, localOff + 28);
    const dataStart = localOff + 30 + localNameLen + localExtraLen;
    const rawSlice = bytes.subarray(dataStart, dataStart + compSize);

    let xmlBytes: Uint8Array;
    if (method === 0) {
      xmlBytes = rawSlice;
    } else if (method === 8) {
      xmlBytes = await inflateRawBytes(rawSlice);
    } else {
      return {
        ok: false,
        text: "",
        error: `Unsupported compression method (${method}) inside .docx.`,
      };
    }

    const xml = dec.decode(xmlBytes);
    const structured = xml
      .replace(/<\/w:tr>/g, "\n")
      .replace(/<\/w:tc>/g, " | ")
      .replace(/<\/w:p>/g, "\n")
      .replace(/<w:tab\/>/g, "\t")
      .replace(/<w:br\b[^>]*\/>/g, "\n");
    const plain = decodeXmlEntities(structured.replace(/<[^>]+>/g, ""))
      .split(/\r?\n/)
      .map((line) => line.replace(/[ \t]+/g, " ").trim())
      .filter(Boolean)
      .join("\n");

    return { ok: true, text: plain };
  }

  return {
    ok: false,
    text: "",
    error: "No word/document.xml content found inside the uploaded .docx archive.",
  };
}
