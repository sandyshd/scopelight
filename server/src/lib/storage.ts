import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { BlobServiceClient, type ContainerClient } from "@azure/storage-blob";
import { env } from "./env.js";

// Azure Blob Storage in the cloud, local disk for development.
let container: ContainerClient | null = null;
if (env.blobConnection) {
  container = BlobServiceClient.fromConnectionString(env.blobConnection).getContainerClient(env.blobContainer);
  container.createIfNotExists().catch((e) => console.error("blob container init failed", e));
}

export function newKey(orgId: number, fileName: string) {
  const ext = path.extname(fileName).toLowerCase().replace(/[^.a-z0-9]/g, "");
  return `org-${orgId}/${crypto.randomUUID()}${ext}`;
}

export async function putObject(key: string, data: Buffer, contentType: string) {
  if (container) {
    await container.getBlockBlobClient(key).uploadData(data, { blobHTTPHeaders: { blobContentType: contentType } });
    return;
  }
  const full = path.join(env.uploadDir, key);
  await fs.mkdir(path.dirname(full), { recursive: true });
  await fs.writeFile(full, data);
}

export async function getObject(key: string): Promise<Buffer> {
  if (container) return container.getBlockBlobClient(key).downloadToBuffer();
  return fs.readFile(path.join(env.uploadDir, key));
}

export async function deleteObject(key: string) {
  if (container) {
    await container.getBlockBlobClient(key).deleteIfExists();
    return;
  }
  await fs.rm(path.join(env.uploadDir, key), { force: true });
}
