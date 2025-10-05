import { VoiceAPIConfig } from '../types/voice-api';
import * as Crypto from 'expo-crypto';

// Voice API Configuration
export const VOICE_API_CONFIG: VoiceAPIConfig = {
  baseUrl: 'https://apitest.voxmind.ai',
  organisationId: 10001,
  jwtToken: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJpbnRlZ3JhdGlvbkB2b3htaW5kLmFpIiwib3JnX2lkIjoxMDAwMSwiZXhwIjoxODQxNDg1NTAwLCJjYW5fY3JlYXRlX3Rva2VucyI6dHJ1ZSwic3ViIjoibWFzdGVyLXRva2VuIn0.5iVoha77VJHcRiqA0a2zoxp9zGc-FAULq6mU6YqH5-Q',
  timeout: 30000,
};

// Generate a new UUID for each enrollment
export const generateUUID = () => {
  return Crypto.randomUUID();
};

// Default user configuration
export const DEFAULT_USER_CONFIG = {
  external_id: generateUUID(), // Use proper UUID instead of custom ID
  device_fingerprint: 'expo-mobile-app',
  device_type: 1 as const, // Mobile
  language: 'en-UK' as const,
};