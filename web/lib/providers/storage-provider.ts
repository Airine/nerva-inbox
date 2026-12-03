import { mkdir, open, readdir, realpath } from "node:fs/promises";
import { constants } from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";

export type StoredObjectRef = {
  provider: "localfs" | "juicefs" | "nervafs";
  uri: string;
  path: string;
  contentType?: string;
  createdAt: string;
};

export type PutObjectInput = {
  prefix: string;
  name?: string;
  body: string | Buffer;
  contentType?: string;
};

export interface StorageProvider {
  putObject(input: PutObjectInput): Promise<StoredObjectRef>;
  getObject(ref: StoredObjectRef): Promise<Buffer>;
  listObjects(prefix: string): Promise<StoredObjectRef[]>;
}

function safePathPart(value: string) {
  const part = value.replace(/[^a-zA-Z0-9._=-]+/g, "-").replace(/^-+|-+$/g, "");
  return !part || part === "." || part === ".." ? "object" : part;
}

function assertContained(root: string, candidate: string) {
  const relative = path.relative(root, candidate);
  if (!relative || relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
    throw new Error("Artifact path is outside its storage root");
  }
}

export class LocalFsStorageProvider implements StorageProvider {
  constructor(
    private readonly root = process.env.NERVA_LOCALFS_ROOT ?? "/tmp/nerva-inbox-artifacts",
    private readonly providerName: "localfs" | "juicefs" = "localfs"
  ) {}

  async putObject(input: PutObjectInput): Promise<StoredObjectRef> {
    const prefix = safePathPart(input.prefix);
    const name = safePathPart(input.name ?? `${Date.now()}-${randomBytes(4).toString("hex")}.txt`);
    const directory = await this.resolveDirectory(prefix, true);
    const filePath = path.join(/* turbopackIgnore: true */ directory, name);
    const handle = await open(/* turbopackIgnore: true */ filePath, constants.O_WRONLY | constants.O_CREAT | constants.O_TRUNC | constants.O_NOFOLLOW, 0o600);
    try {
      await handle.chmod(0o600);
      await handle.writeFile(input.body);
    } finally {
      await handle.close();
    }
    return {
      provider: this.providerName,
      uri: `${this.providerName}://${prefix}/${name}`,
      path: filePath,
      contentType: input.contentType,
      createdAt: new Date().toISOString()
    };
  }

  async getObject(ref: StoredObjectRef): Promise<Buffer> {
    const root = await realpath(/* turbopackIgnore: true */ this.root);
    const target = await realpath(/* turbopackIgnore: true */ ref.path);
    assertContained(root, target);
    const handle = await open(/* turbopackIgnore: true */ target, constants.O_RDONLY | constants.O_NOFOLLOW);
    try {
      return await handle.readFile();
    } finally {
      await handle.close();
    }
  }

  async listObjects(prefix: string): Promise<StoredObjectRef[]> {
    const safePrefix = safePathPart(prefix);
    let directory: string;
    try {
      directory = await this.resolveDirectory(safePrefix);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw error;
    }
    const entries = await readdir(/* turbopackIgnore: true */ directory, { withFileTypes: true });
    return entries.filter(entry => entry.isFile()).map(({ name }) => ({
      provider: this.providerName,
      uri: `${this.providerName}://${safePrefix}/${name}`,
      path: path.join(/* turbopackIgnore: true */ directory, name),
      createdAt: new Date(0).toISOString()
    }));
  }

  private async resolveDirectory(prefix: string, create = false) {
    if (create) await mkdir(/* turbopackIgnore: true */ this.root, { recursive: true, mode: 0o700 });
    const root = await realpath(/* turbopackIgnore: true */ this.root);
    const directory = path.join(/* turbopackIgnore: true */ root, prefix);
    if (create) await mkdir(/* turbopackIgnore: true */ directory, { recursive: true, mode: 0o700 });
    const resolved = await realpath(/* turbopackIgnore: true */ directory);
    assertContained(root, resolved);
    return resolved;
  }
}

export class JuiceFsStorageProvider extends LocalFsStorageProvider {
  constructor(root = process.env.NERVA_JUICEFS_ROOT ?? process.env.NERVA_LOCALFS_ROOT ?? "/tmp/nerva-inbox-artifacts") {
    super(root, "juicefs");
  }
}

export class NervaFsStorageProvider implements StorageProvider {
  async putObject(): Promise<StoredObjectRef> {
    throw new Error("NervaFsStorageProvider is a future provider contract and is not configured in V1");
  }

  async getObject(): Promise<Buffer> {
    throw new Error("NervaFsStorageProvider is a future provider contract and is not configured in V1");
  }

  async listObjects(): Promise<StoredObjectRef[]> {
    throw new Error("NervaFsStorageProvider is a future provider contract and is not configured in V1");
  }
}
