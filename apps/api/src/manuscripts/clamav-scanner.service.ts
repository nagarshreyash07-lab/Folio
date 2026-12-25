import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { connect } from 'node:net';

export type ScanResult = 'CLEAN' | 'INFECTED' | 'UNAVAILABLE';

/** Minimal ClamAV clamd INSTREAM client. A missing scanner never marks content clean. */
@Injectable()
export class ClamAvScannerService {
  async scan(buffer: Buffer): Promise<ScanResult> {
    const host = process.env.CLAMAV_HOST;
    if (!host) return 'UNAVAILABLE';
    const port = Number(process.env.CLAMAV_PORT ?? 3310);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw new ServiceUnavailableException('Malware scanner configuration is invalid.');
    }

    return new Promise<ScanResult>((resolve, reject) => {
      const socket = connect({ host, port });
      let response = '';
      let settled = false;
      const finish = (error?: Error, result?: ScanResult) => {
        if (settled) return;
        settled = true;
        socket.destroy();
        if (error) reject(error);
        else resolve(result ?? 'UNAVAILABLE');
      };

      socket.setTimeout(Number(process.env.CLAMAV_TIMEOUT_MS ?? 30_000));
      socket.on('connect', () => {
        socket.write(Buffer.from('zINSTREAM\0', 'utf8'));
        const chunkSize = 64 * 1024;
        for (let offset = 0; offset < buffer.length; offset += chunkSize) {
          const chunk = buffer.subarray(offset, Math.min(offset + chunkSize, buffer.length));
          const length = Buffer.alloc(4);
          length.writeUInt32BE(chunk.length, 0);
          socket.write(length);
          socket.write(chunk);
        }
        socket.write(Buffer.alloc(4));
      });
      socket.on('data', (data: Buffer) => { response += data.toString('utf8'); });
      socket.on('end', () => {
        if (response.includes(' OK')) finish(undefined, 'CLEAN');
        else if (response.includes(' FOUND')) finish(undefined, 'INFECTED');
        else finish(new Error('Malware scanner returned an unexpected response.'));
      });
      socket.on('timeout', () => finish(new Error('Malware scanner timed out.')));
      socket.on('error', () => finish(new Error('Malware scanner is unavailable.')));
    });
  }
}
