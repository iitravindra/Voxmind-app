import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system';
import { DeviceType, LanguageCode } from '../types/voice-api';

export class VoiceUtils {
  static generateRequestUUID(): string {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
      const r = Math.random() * 16 | 0;
      const v = c === 'x' ? r : (r & 0x3 | 0x8);
      return v.toString(16);
    });
  }

  static getDeviceType(): DeviceType {
    if (Platform.OS === 'ios' || Platform.OS === 'android') {
      return 1; // Mobile
    }

    if (Platform.OS === 'web') {
      return 2; // Desktop/Web
    }

    return 4; // Other
  }

  static generateDeviceFingerprint(): string {
    const components = [
      Platform.OS,
      Platform.Version.toString(),
      Platform.select({
        ios: 'iOS',
        android: 'Android',
        web: 'Web',
        default: 'Unknown'
      }),
      Date.now().toString()
    ];

    // Use FileSystem base64 encoding which works in React Native
    const combined = components.join('|');
    try {
      // Use btoa if available (web), otherwise use a simple hash
      if (typeof btoa !== 'undefined') {
        return btoa(combined).slice(0, 64);
      } else {
        // Simple hash for React Native
        let hash = 0;
        for (let i = 0; i < combined.length; i++) {
          const char = combined.charCodeAt(i);
          hash = ((hash << 5) - hash) + char;
          hash = hash & hash; // Convert to 32-bit integer
        }
        return Math.abs(hash).toString(36).padEnd(64, '0').slice(0, 64);
      }
    } catch {
      // Fallback to simple hash
      let hash = 0;
      for (let i = 0; i < combined.length; i++) {
        const char = combined.charCodeAt(i);
        hash = ((hash << 5) - hash) + char;
        hash = hash & hash;
      }
      return Math.abs(hash).toString(36).padEnd(64, '0').slice(0, 64);
    }
  }

  static detectLanguage(): LanguageCode {
    // In React Native, we can use the device's locale
    // For now, defaulting to en-UK as per the existing implementation
    return 'en-UK';
  }

  static validateAudioData(audioData: string): {
    isValid: boolean;
    errors: string[];
  } {
    const errors: string[] = [];

    if (!audioData) {
      errors.push('No audio data provided');
      return { isValid: false, errors };
    }

    // Basic base64 validation
    try {
      // Check if base64 is valid format
      const base64Regex = /^[A-Za-z0-9+/]*={0,2}$/;
      if (!base64Regex.test(audioData)) {
        errors.push('Invalid base64 format');
        return { isValid: false, errors };
      }

      // Estimate byte size (base64 is ~4/3 times larger than original)
      const estimatedSize = (audioData.length * 3) / 4;

      const minSize = 1024; // 1KB
      const maxSize = 50 * 1024 * 1024; // 50MB

      if (estimatedSize < minSize) {
        errors.push(`Audio data too small: ~${Math.round(estimatedSize)} bytes (min: ${minSize} bytes)`);
      }

      if (estimatedSize > maxSize) {
        errors.push(`Audio data too large: ~${Math.round(estimatedSize)} bytes (max: ${maxSize} bytes)`);
      }
    } catch (error) {
      errors.push('Invalid base64 audio data');
    }

    return {
      isValid: errors.length === 0,
      errors,
    };
  }

  static formatDuration(seconds: number): string {
    const minutes = Math.floor(seconds / 60);
    const remainingSeconds = Math.floor(seconds % 60);
    return `${minutes}:${remainingSeconds.toString().padStart(2, '0')}`;
  }

  static formatFileSize(bytes: number): string {
    const units = ['B', 'KB', 'MB', 'GB'];
    let size = bytes;
    let unitIndex = 0;

    while (size >= 1024 && unitIndex < units.length - 1) {
      size /= 1024;
      unitIndex++;
    }

    return `${size.toFixed(unitIndex > 0 ? 2 : 0)} ${units[unitIndex]}`;
  }

  static detectAudioMimeType(uri: string): string {
    // Extract file extension from URI (works for both file:// URIs and direct paths)
    const extension = uri.split('.').pop()?.toLowerCase();

    switch (extension) {
      case 'm4a':
        return 'audio/m4a';
      case 'wav':
        return 'audio/wav';
      case 'mp3':
        return 'audio/mpeg';
      case 'aac':
        return 'audio/aac';
      case 'ogg':
        return 'audio/ogg';
      default:
        // Default to m4a as that's what Expo HIGH_QUALITY preset typically produces
        console.log(`[VoiceUtils] Unknown audio extension: ${extension}, defaulting to audio/m4a`);
        return 'audio/m4a';
    }
  }

  static async convertAudioUriToBase64(uri: string): Promise<string> {
    try {
      console.log(`[VoiceUtils] Converting audio URI to base64: ${uri}`);

      // Check if this is a remote URL or local file
      const isRemoteUrl = uri.startsWith('http://') || uri.startsWith('https://');

      let base64Audio: string;

      if (isRemoteUrl) {
        // Handle remote URLs with fetch
        console.log(`[VoiceUtils] Processing remote URL with fetch...`);

        const response = await fetch(uri);

        if (!response.ok) {
          throw new Error(`HTTP ${response.status}: ${response.statusText}`);
        }

        // Check content type
        const contentType = response.headers.get('content-type') || '';
        if (!contentType.startsWith('audio/')) {
          console.warn(`[VoiceUtils] Warning: Content type is ${contentType}, expected audio/*`);
        }

        const arrayBuffer = await response.arrayBuffer();

        if (arrayBuffer.byteLength === 0) {
          throw new Error('Audio file is empty (0 bytes)');
        }

        console.log(`[VoiceUtils] Downloaded ${arrayBuffer.byteLength} bytes`);

        // Convert ArrayBuffer to base64
        const uint8Array = new Uint8Array(arrayBuffer);
        let binary = '';
        for (let i = 0; i < uint8Array.length; i++) {
          binary += String.fromCharCode(uint8Array[i]);
        }

        if (typeof btoa !== 'undefined') {
          base64Audio = btoa(binary);
        } else {
          // Manual base64 encoding for React Native
          const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
          let result = '';
          let i = 0;

          while (i < binary.length) {
            const a = binary.charCodeAt(i++);
            const b = i < binary.length ? binary.charCodeAt(i++) : 0;
            const c = i < binary.length ? binary.charCodeAt(i++) : 0;

            const bitmap = (a << 16) | (b << 8) | c;

            result += chars.charAt((bitmap >> 18) & 63);
            result += chars.charAt((bitmap >> 12) & 63);
            result += chars.charAt((bitmap >> 6) & 63);
            result += chars.charAt(bitmap & 63);
          }

          // Add padding
          const padding = binary.length % 3;
          if (padding === 1) {
            result = result.slice(0, -2) + '==';
          } else if (padding === 2) {
            result = result.slice(0, -1) + '=';
          }

          base64Audio = result;
        }

        console.log(`[VoiceUtils] Remote fetch: converted to base64, length: ${base64Audio.length}`);

      } else {
        // Handle local files with FileSystem
        console.log(`[VoiceUtils] Processing local file with FileSystem...`);

        try {
          // Use legacy FileSystem API for compatibility
          const fileInfo = await FileSystem.getInfoAsync(uri);
          if (!fileInfo.exists) {
            throw new Error('Audio file does not exist');
          }

          console.log(`[VoiceUtils] File exists, size: ${fileInfo.size} bytes`);

          if (fileInfo.size === 0) {
            throw new Error('Audio file is empty (0 bytes)');
          }

          base64Audio = await FileSystem.readAsStringAsync(uri, {
            encoding: 'base64',
          });

          console.log(`[VoiceUtils] FileSystem: converted to base64, length: ${base64Audio.length}`);

        } catch (fsError) {
          console.warn(`[VoiceUtils] FileSystem method failed, trying fetch fallback:`, fsError);

          // Fallback to fetch even for local files
          const response = await fetch(uri);

          if (!response.ok) {
            throw new Error(`HTTP ${response.status}: ${response.statusText}`);
          }

          const arrayBuffer = await response.arrayBuffer();
          const uint8Array = new Uint8Array(arrayBuffer);

          let binary = '';
          for (let i = 0; i < uint8Array.length; i++) {
            binary += String.fromCharCode(uint8Array[i]);
          }

          base64Audio = btoa(binary);
          console.log(`[VoiceUtils] Fetch fallback: converted to base64, length: ${base64Audio.length}`);
        }
      }

      console.log(`[VoiceUtils] Successfully converted audio to base64, length: ${base64Audio.length}`);

      // Validate the audio data
      const validation = this.validateAudioData(base64Audio);
      if (!validation.isValid) {
        throw new Error(`Invalid audio data: ${validation.errors.join(', ')}`);
      }

      return base64Audio;
    } catch (error) {
      console.error(`[VoiceUtils] Failed to convert audio URI to base64:`, error);
      throw new Error(`Failed to convert audio URI to base64: ${this.getErrorMessage(error)}`);
    }
  }

  static createMultipartFormData(data: Record<string, any>): FormData {
    const formData = new FormData();

    Object.keys(data).forEach(key => {
      const value = data[key];
      if (value !== undefined && value !== null) {
        formData.append(key, value.toString());
      }
    });

    return formData;
  }

  static isValidUUID(uuid: string): boolean {
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    return uuidRegex.test(uuid);
  }

  static isValidLanguageCode(language: string): boolean {
    const languageRegex = /^[a-z]{2}-[A-Z]{2}$/;
    return languageRegex.test(language);
  }

  static getErrorMessage(error: any): string {
    let message: string;

    if (error?.message && typeof error.message === 'string') {
      message = error.message;
    } else if (typeof error === 'string') {
      message = error;
    } else if (error?.toString) {
      try {
        message = error.toString();
      } catch {
        message = 'Unknown error occurred';
      }
    } else {
      message = 'Unknown error occurred';
    }

    // Sanitize URLs from error messages
    return message.replace(/https?:\/\/[^\s]+/g, '[internal-url]');
  }

  static async delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}