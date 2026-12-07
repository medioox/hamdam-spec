import { Injectable } from '@nestjs/common';

/** Hook called after a new version is stored. Phase 2 wires this to the content queue. */
@Injectable()
export class PackagePipeline {
  async onVersionStored(_versionId: string): Promise<void> {}
}
