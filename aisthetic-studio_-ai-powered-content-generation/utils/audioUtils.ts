
// Helper function to decode base64 string to Uint8Array
function decode(base64: string): Uint8Array {
    const binaryString = atob(base64);
    const len = binaryString.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
        bytes[i] = binaryString.charCodeAt(i);
    }
    return bytes;
}

function writeString(view: DataView, offset: number, string: string) {
    for (let i = 0; i < string.length; i++) {
        view.setUint8(offset + i, string.charCodeAt(i));
    }
}

function pcmToWav(pcm: Int16Array, sampleRate: number): Blob {
    const numChannels = 1;
    const bitsPerSample = 16;
    const dataSize = pcm.length * (bitsPerSample / 8);
    const blockAlign = numChannels * (bitsPerSample / 8);
    const byteRate = sampleRate * blockAlign;

    const buffer = new ArrayBuffer(44 + dataSize);
    const view = new DataView(buffer);

    // RIFF header
    writeString(view, 0, 'RIFF');
    view.setUint32(4, 36 + dataSize, true);
    writeString(view, 8, 'WAVE');
    
    // fmt chunk
    writeString(view, 12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true); // Audio format (1 = PCM)
    view.setUint16(22, numChannels, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, byteRate, true);
    view.setUint16(32, blockAlign, true);
    view.setUint16(34, bitsPerSample, true);
    
    // data chunk
    writeString(view, 36, 'data');
    view.setUint32(40, dataSize, true);

    // Write PCM data
    let offset = 44;
    for (let i = 0; i < pcm.length; i++, offset += 2) {
        view.setInt16(offset, pcm[i], true);
    }

    return new Blob([view], { type: 'audio/wav' });
}

export function createWavAndMp3Blobs(base64Pcm: string): { wavBlob: Blob, mp3Blob: Blob | null } {
    const pcmData = decode(base64Pcm);
    const pcmInt16 = new Int16Array(pcmData.buffer);
    const sampleRate = 24000;

    const wavBlob = pcmToWav(pcmInt16, sampleRate);
    
    let mp3Blob: Blob | null = null;
    if (typeof window.lamejs !== 'undefined') {
        const mp3encoder = new window.lamejs.Mp3Encoder(1, sampleRate, 128); // 1 channel, 128 kbps
        const mp3Data: Int8Array[] = [];
        const sampleBlockSize = 1152; 

        for (let i = 0; i < pcmInt16.length; i += sampleBlockSize) {
            const sampleChunk = pcmInt16.subarray(i, i + sampleBlockSize);
            const mp3buf = mp3encoder.encodeBuffer(sampleChunk);
            if (mp3buf.length > 0) {
                mp3Data.push(mp3buf);
            }
        }
        const mp3buf = mp3encoder.flush(); 
        if (mp3buf.length > 0) {
            mp3Data.push(mp3buf);
        }
        mp3Blob = new Blob(mp3Data, { type: 'audio/mp3' });
    } else {
        console.error("LameJS library not loaded!");
    }

    return { wavBlob, mp3Blob };
}
