import {
  DeleteObjectCommand,
  PutObjectCommand,
  S3Client,
  type S3ClientConfig,
} from "@aws-sdk/client-s3";

type S3Global = {
  client?: S3Client;
};

const globalForS3 = globalThis as unknown as S3Global;

function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Не задана переменная окружения ${name}. Проверьте .env (см. .env.example).`);
  }
  return value;
}

export function isS3Configured(): boolean {
  return Boolean(
    process.env.S3_BUCKET &&
    process.env.S3_ACCESS_KEY_ID &&
    process.env.S3_SECRET_ACCESS_KEY &&
    process.env.S3_PUBLIC_BASE_URL,
  );
}

export function getS3Client(): S3Client {
  if (globalForS3.client) return globalForS3.client;

  const endpoint = process.env.S3_ENDPOINT?.trim();
  const config: S3ClientConfig = {
    region: process.env.S3_REGION?.trim() || "ru-1",
    credentials: {
      accessKeyId: requireEnv("S3_ACCESS_KEY_ID"),
      secretAccessKey: requireEnv("S3_SECRET_ACCESS_KEY"),
    },
    forcePathStyle: process.env.S3_FORCE_PATH_STYLE === "true",
  };

  if (endpoint) {
    config.endpoint = endpoint;
  }

  globalForS3.client = new S3Client(config);
  return globalForS3.client;
}

/** Публичный URL объекта. Ключ может содержать слэши — кодируем каждый сегмент. */
export function getPublicUrl(key: string): string {
  const base = requireEnv("S3_PUBLIC_BASE_URL").replace(/\/+$/, "");
  const encodedKey = key
    .split("/")
    .filter(Boolean)
    .map((segment) => encodeURIComponent(segment))
    .join("/");

  return `${base}/${encodedKey}`;
}

export type UploadObjectInput = {
  key: string;
  body: Buffer | Uint8Array;
  contentType: string;
  cacheControl?: string;
};

export type UploadedObject = {
  key: string;
  url: string;
};

/**
 * Загрузка готового объекта в S3-совместимое хранилище.
 * Файлы неизменяемы (ключ содержит UUID), поэтому кэшируем их на год.
 */
export async function uploadObject({
  key,
  body,
  contentType,
  cacheControl = "public, max-age=31536000, immutable",
}: UploadObjectInput): Promise<UploadedObject> {
  await getS3Client().send(
    new PutObjectCommand({
      Bucket: requireEnv("S3_BUCKET"),
      Key: key,
      Body: body,
      ContentType: contentType,
      CacheControl: cacheControl,
    }),
  );

  return { key, url: getPublicUrl(key) };
}

export async function deleteObject(key: string): Promise<void> {
  await getS3Client().send(
    new DeleteObjectCommand({
      Bucket: requireEnv("S3_BUCKET"),
      Key: key,
    }),
    { abortSignal: AbortSignal.timeout(5000) },
  );
}
