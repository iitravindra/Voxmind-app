import { useColorScheme } from "@/hooks/useColorScheme";
import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Animated,
  Modal,
  Pressable,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
// TODO: Migrate from expo-av to expo-audio in SDK 54+
import { cn } from "@/lib/utils";
import { Audio } from "expo-av";
import * as DocumentPicker from "expo-document-picker";
import * as Haptics from "expo-haptics";
import { useRouter } from "expo-router";
import { Info, Link, Mic, Upload } from "lucide-react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { VoiceAPIClient, VoiceAPIError } from "../../services/voice-api-client";
import {
  DEFAULT_USER_CONFIG,
  VOICE_API_CONFIG,
} from "../../services/voice-config";

interface VoiceState {
  recording: Audio.Recording | null;
  isRecording: boolean;
  recordingTime: number;
  isProcessing: boolean;
  status: "idle" | "recording" | "processing" | "completed" | "error";
  completedResponse?: any;
}

const initialState: VoiceState = {
  recording: null,
  isRecording: false,
  recordingTime: 0,
  isProcessing: false,
  status: "idle",
  completedResponse: undefined,
};

export default function HomeScreen() {
  const [state, setState] = useState<VoiceState>(initialState);
  const [showInfoModal, setShowInfoModal] = useState(false);
  const [audioUrl, setAudioUrl] = useState("");
  const [inputMethod, setInputMethod] = useState<"microphone" | "url" | "file">(
    "microphone"
  );
  const [selectedFile, setSelectedFile] =
    useState<DocumentPicker.DocumentPickerResult | null>(null);
  const [isProcessingUrl, setIsProcessingUrl] = useState(false);
  const [isProcessingFile, setIsProcessingFile] = useState(false);

  const router = useRouter();
  const timeoutRef = useRef<number | null>(null);
  const intervalRef = useRef<number | null>(null);
  const pulseAnimation = useRef(new Animated.Value(1)).current;
  const progressAnimation = useRef(new Animated.Value(0)).current;
  const waveAnimation = useRef(new Animated.Value(0)).current;
  const voiceClientRef = useRef<VoiceAPIClient | null>(null);

  const colorScheme = useColorScheme();
  const isDark = colorScheme === "dark";

  const updateState = (updates: Partial<VoiceState>) => {
    setState((prev) => ({ ...prev, ...updates }));
  };

  // Initialize Voice API client
  useEffect(() => {
    try {
      voiceClientRef.current = new VoiceAPIClient(VOICE_API_CONFIG);
      console.log("[Home] Voice API client initialized");

      // Perform health check
      VoiceAPIClient.healthCheck(VOICE_API_CONFIG.baseUrl).then((isHealthy) => {
        if (isHealthy) {
          console.log("[Home] API health check passed");
        } else {
          console.warn("[Home] API health check failed");
        }
      });
    } catch (error) {
      console.error("[Home] Failed to initialize:", error);
    }

    return () => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
      }
    };
  }, []);

  // Animation effects
  useEffect(() => {
    if (state.isRecording || state.isProcessing) {
      Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnimation, {
            toValue: 1.1,
            duration: 1000,
            useNativeDriver: true,
          }),
          Animated.timing(pulseAnimation, {
            toValue: 1,
            duration: 1000,
            useNativeDriver: true,
          }),
        ])
      ).start();

      if (state.isRecording) {
        Animated.loop(
          Animated.timing(waveAnimation, {
            toValue: 1,
            duration: 2000,
            useNativeDriver: true,
          })
        ).start();

        progressAnimation.setValue(0);
        Animated.timing(progressAnimation, {
          toValue: 1,
          duration: 30000,
          useNativeDriver: false,
        }).start();
      }
    } else {
      pulseAnimation.setValue(1);
      waveAnimation.setValue(0);
      progressAnimation.setValue(0);
    }
  }, [
    state.isRecording,
    state.isProcessing,
    pulseAnimation,
    waveAnimation,
    progressAnimation,
  ]);

  const startRecording = async () => {
    try {
      // Haptic feedback for button press
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

      console.log("[Home] Starting recording for verification");
      const { status } = await Audio.requestPermissionsAsync();

      if (status !== "granted") {
        Alert.alert(
          "Permission Required",
          "Please grant microphone permission to record audio.",
          [{ text: "OK" }]
        );
        return;
      }

      await Audio.setAudioModeAsync({
        allowsRecordingIOS: true,
        playsInSilentModeIOS: true,
      });

      const recording = new Audio.Recording();
      await recording.prepareToRecordAsync(
        Audio.RecordingOptionsPresets.HIGH_QUALITY
      );
      await recording.startAsync();

      updateState({
        recording,
        isRecording: true,
        recordingTime: 0,
        status: "recording",
      });

      // Start timer
      intervalRef.current = setInterval(() => {
        setState((prev) => ({
          ...prev,
          recordingTime: prev.recordingTime + 1,
        }));
      }, 1000);

      // Auto-stop after 30 seconds
      timeoutRef.current = setTimeout(() => {
        stopRecording(false);
      }, 30000);
    } catch (error) {
      console.error("[Home] Failed to start recording:", error);
      Alert.alert(
        "Recording Error",
        "Failed to start recording. Please try again.",
        [{ text: "OK" }]
      );
    }
  };

  const stopRecording = async (cancelled: boolean = false) => {
    try {
      // Haptic feedback for stop action
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
        timeoutRef.current = null;
      }

      if (state.recording) {
        await state.recording.stopAndUnloadAsync();

        if (!cancelled) {
          const uri = state.recording.getURI();
          if (uri) {
            updateState({
              recording: null,
              isRecording: false,
              isProcessing: true,
              status: "processing",
            });

            await processVoiceVerification(uri);
          }
        } else {
          updateState({
            recording: null,
            isRecording: false,
            status: "idle",
            recordingTime: 0,
          });
        }
      }
    } catch (error) {
      console.error("[Home] Error stopping recording:", error);
      updateState({
        recording: null,
        isRecording: false,
        isProcessing: false,
        status: "error",
      });
    }
  };

  const processVoiceVerification = async (audioUri: string) => {
    if (!voiceClientRef.current) {
      throw new Error("Voice API client not initialized");
    }

    try {
      console.log(`[Home] Processing verification using voice matching`);

      const response = await voiceClientRef.current.verifyFromAudioUri(
        audioUri,
        undefined, // No external_id - let API identify user from voice
        {
          deviceFingerprint: DEFAULT_USER_CONFIG.device_fingerprint,
          deviceType: DEFAULT_USER_CONFIG.device_type,
          language: DEFAULT_USER_CONFIG.language,
        }
      );

      console.log("[Home] Verification successful:", response);

      updateState({
        isProcessing: false,
        status: "completed",
        completedResponse: JSON.stringify({
          success: response.success,
          message: "Voice verification completed successfully",
          data: response.data,
          type: "verification",
          verificationDetails: {
            verification_id: response.data?.verification_id,
            external_id: response.data?.external_id || "Voice-matched",
            recording_duration: state.recordingTime,
            processing_time: Date.now(),
            result: response.data?.result,
            is_match:
              response.data?.is_match || response.data?.result === "PASS",
            match_score: response.data?.match_score,
            confidence_level: response.data?.confidence_level,
            message: response.data?.message,
          },
        }),
      });

      // Reset processing states
      setIsProcessingUrl(false);
      setIsProcessingFile(false);

      // Auto-navigate to results
      setTimeout(() => {
        router.push({
          pathname: "/(tabs)/results",
          params: {
            response: JSON.stringify({
              success: response.success,
              message: "Voice verification completed successfully",
              data: response.data,
              type: "verification",
              verificationDetails: {
                verification_id: response.data?.verification_id,
                external_id: response.data?.external_id || "Voice-matched",
                recording_duration: state.recordingTime,
                processing_time: Date.now(),
                result: response.data?.result,
                is_match:
                  response.data?.is_match || response.data?.result === "PASS",
                match_score: response.data?.match_score,
                confidence_level: response.data?.confidence_level,
                message: response.data?.message,
              },
            }),
            type: "verification",
          },
        });
      }, 2000);
    } catch (error) {
      console.error("[Home] Verification failed:", error);

      // Reset processing states
      setIsProcessingUrl(false);
      setIsProcessingFile(false);

      updateState({
        isProcessing: false,
        status: "error",
      });

      let errorMessage = "Verification failed. Please try again.";
      if (error instanceof VoiceAPIError) {
        switch (error.code) {
          case "NOT_FOUND":
            errorMessage = "No enrolled voice found for this user.";
            break;
          case "INVALID_AUDIO_DATA":
            errorMessage = "Invalid audio data. Please record again.";
            break;
          default:
            errorMessage = `Verification failed: ${error.message}`;
        }
      }

      Alert.alert("Verification Failed", errorMessage, [
        { text: "OK", onPress: () => updateState({ status: "idle" }) },
      ]);
    }
  };

  const resetToInitialState = () => {
    updateState(initialState);
  };

  // Validate direct audio file URLs only
  const validateAudioUrl = (
    url: string
  ): { isValid: boolean; error?: string } => {
    try {
      const urlObj = new URL(url);

      // Check for direct audio file extensions
      const audioExtensions = [".mp3", ".wav", ".m4a", ".aac", ".ogg", ".flac"];
      const pathname = urlObj.pathname.toLowerCase();

      const isAudioFile = audioExtensions.some((ext) => pathname.endsWith(ext));

      if (!isAudioFile) {
        return {
          isValid: false,
          error:
            "Please provide a direct link to an audio file (MP3, WAV, M4A, AAC, OGG, or FLAC).",
        };
      }

      return { isValid: true };
    } catch {
      return {
        isValid: false,
        error: "Invalid URL format. Please enter a valid URL.",
      };
    }
  };

  // Process verification from direct audio URL
  const processUrlVerification = async () => {
    if (!audioUrl.trim()) return;

    setIsProcessingUrl(true);

    try {
      console.log("[Home] Processing direct audio URL:", audioUrl);

      const validation = validateAudioUrl(audioUrl.trim());

      if (!validation.isValid) {
        throw new Error(validation.error || "Invalid URL");
      }

      // Use the URL directly since it's a direct audio file
      await processVoiceVerification(audioUrl.trim());
    } catch (error) {
      console.error("[Home] URL verification failed:", error);
      setIsProcessingUrl(false);

      const errorMessage =
        error instanceof Error
          ? error.message
          : "Failed to process audio from URL";

      Alert.alert("URL Verification Failed", errorMessage, [
        {
          text: "Use File Upload",
          onPress: () => {
            setInputMethod("file");
            setAudioUrl("");
          },
        },
        {
          text: "Try Another URL",
          onPress: () => {
            setAudioUrl("");
          },
        },
        { text: "Cancel", style: "cancel" },
      ]);
    }
  };

  // Validate uploaded file
  const validateAudioFile = (
    file: DocumentPicker.DocumentPickerAsset
  ): { isValid: boolean; error?: string } => {
    const supportedTypes = [
      "audio/mpeg",
      "audio/mp3",
      "audio/wav",
      "audio/x-wav",
      "audio/m4a",
      "audio/aac",
      "audio/ogg",
      "audio/flac",
    ];

    const supportedExtensions = [
      ".mp3",
      ".wav",
      ".m4a",
      ".aac",
      ".ogg",
      ".flac",
    ];

    // Check file type
    if (
      file.mimeType &&
      !supportedTypes.includes(file.mimeType.toLowerCase())
    ) {
      return {
        isValid: false,
        error: `Unsupported file type: ${file.mimeType}. Please use MP3, WAV, M4A, AAC, OGG, or FLAC files.`,
      };
    }

    // Check file extension as fallback
    if (file.name) {
      const extension = file.name.toLowerCase();
      if (!supportedExtensions.some((ext) => extension.endsWith(ext))) {
        return {
          isValid: false,
          error: `Unsupported file extension. Please use MP3, WAV, M4A, AAC, OGG, or FLAC files.`,
        };
      }
    }

    // Check file size (limit to 50MB)
    if (file.size && file.size > 50 * 1024 * 1024) {
      return {
        isValid: false,
        error: "File is too large. Please use files smaller than 50MB.",
      };
    }

    return { isValid: true };
  };

  // Handle file selection
  const selectAudioFile = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: "audio/*",
        copyToCacheDirectory: true,
        multiple: false,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const file = result.assets[0];
        const validation = validateAudioFile(file);

        if (!validation.isValid) {
          Alert.alert("Invalid File", validation.error!, [{ text: "OK" }]);
          return;
        }

        setSelectedFile(result);
        console.log(
          "[Home] File selected:",
          file.name,
          file.size,
          file.mimeType
        );
      }
    } catch (error) {
      console.error("[Home] File selection failed:", error);
      Alert.alert(
        "File Selection Failed",
        "Failed to select file. Please try again.",
        [{ text: "OK" }]
      );
    }
  };

  // Process verification from uploaded file
  const processFileVerification = async () => {
    if (
      !selectedFile ||
      selectedFile.canceled ||
      !selectedFile.assets ||
      selectedFile.assets.length === 0
    ) {
      Alert.alert("No File Selected", "Please select an audio file first.", [
        { text: "OK" },
      ]);
      return;
    }

    setIsProcessingFile(true);

    try {
      const file = selectedFile.assets[0];
      console.log("[Home] Processing file verification:", file.name);

      // Validate file again before processing
      const validation = validateAudioFile(file);
      if (!validation.isValid) {
        throw new Error(validation.error);
      }

      // Process with existing verification function
      await processVoiceVerification(file.uri);
    } catch (error) {
      console.error("[Home] File verification failed:", error);
      setIsProcessingFile(false);

      let errorMessage =
        "Failed to process audio file. Please check the file and try again.";

      if (error instanceof Error) {
        if (error.message.includes("No audio data provided")) {
          errorMessage =
            "The selected file appears to be empty or corrupted. Please select a different audio file.";
        } else if (error.message.includes("Invalid audio data")) {
          errorMessage =
            "The selected file is not a valid audio format. Please ensure the file is MP3, WAV, M4A, AAC, OGG, or FLAC.";
        } else if (error.message.includes("Audio file does not exist")) {
          errorMessage =
            "The selected file could not be accessed. Please try selecting the file again.";
        } else if (error.message.includes("Audio data too small")) {
          errorMessage =
            "The audio file is too short or small. Please use an audio file with at least a few seconds of content.";
        } else if (error.message.includes("Audio data too large")) {
          errorMessage =
            "The audio file is too large. Please use files smaller than 50MB.";
        } else {
          errorMessage = error.message;
        }
      }

      Alert.alert("File Verification Failed", errorMessage, [{ text: "OK" }]);
    }
  };

  const formatTime = (seconds: number): string => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, "0")}:${secs
      .toString()
      .padStart(2, "0")}`;
  };

  return (
    <SafeAreaView className="flex-1" edges={["top"]}>
      <View className={cn("flex-1 px-4", isDark ? "bg-black" : "bg-gray-50")}>
        <View style={{ paddingBottom: 20 }}>
          <View className="items-center pt-12 pb-8">
            <View className="flex-row items-center justify-center w-full relative mb-2">
              <Text
                className={cn(
                  "text-3xl font-bold text-center",
                  isDark ? "text-white" : "text-gray-900"
                )}
              >
                VoxMind
              </Text>
              <TouchableOpacity
                className="absolute right-0 p-3 rounded-full bg-blue-500/10"
                onPress={() => setShowInfoModal(true)}
                activeOpacity={0.7}
              >
                <Info size={20} color={isDark ? "#60A5FA" : "#3B82F6"} />
              </TouchableOpacity>
            </View>
            <Text
              className={cn(
                "text-lg text-center font-medium",
                isDark ? "text-gray-300" : "text-gray-600"
              )}
            >
              Voice Identity Verification
            </Text>
          </View>

          {/* Audio Input Selection */}
          <View
            className={cn(
              "mb-6 p-5 rounded-2xl",
              isDark ? "bg-gray-900/50" : "bg-white/70"
            )}
          >
            <Text
              className={cn(
                "text-lg font-bold mb-4",
                isDark ? "text-white" : "text-gray-900"
              )}
            >
              Audio Source
            </Text>

            {/* Input Method Tabs */}
            <View className="flex-row mb-4 p-1 rounded-lg bg-gray-100 dark:bg-gray-800">
              <TouchableOpacity
                className={cn(
                  "flex-1 flex-row items-center justify-center py-2 px-3 rounded-md",
                  inputMethod === "microphone"
                    ? "bg-blue-500"
                    : "bg-transparent"
                )}
                onPress={() => setInputMethod("microphone")}
                activeOpacity={0.7}
              >
                <Mic
                  size={16}
                  color={
                    inputMethod === "microphone"
                      ? "#FFFFFF"
                      : isDark
                      ? "#9CA3AF"
                      : "#6B7280"
                  }
                />
                <Text
                  className={cn(
                    "ml-2 text-sm font-medium",
                    inputMethod === "microphone"
                      ? "text-white"
                      : isDark
                      ? "text-gray-400"
                      : "text-gray-600"
                  )}
                >
                  Record
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                className={cn(
                  "flex-1 flex-row items-center justify-center py-2 px-3 rounded-md",
                  inputMethod === "url" ? "bg-blue-500" : "bg-transparent"
                )}
                onPress={() => setInputMethod("url")}
                activeOpacity={0.7}
              >
                <Link
                  size={16}
                  color={
                    inputMethod === "url"
                      ? "#FFFFFF"
                      : isDark
                      ? "#9CA3AF"
                      : "#6B7280"
                  }
                />
                <Text
                  className={cn(
                    "ml-2 text-sm font-medium",
                    inputMethod === "url"
                      ? "text-white"
                      : isDark
                      ? "text-gray-400"
                      : "text-gray-600"
                  )}
                >
                  Audio URL
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                className={cn(
                  "flex-1 flex-row items-center justify-center py-2 px-3 rounded-md",
                  inputMethod === "file" ? "bg-blue-500" : "bg-transparent"
                )}
                onPress={() => setInputMethod("file")}
                activeOpacity={0.7}
              >
                <Upload
                  size={16}
                  color={
                    inputMethod === "file"
                      ? "#FFFFFF"
                      : isDark
                      ? "#9CA3AF"
                      : "#6B7280"
                  }
                />
                <Text
                  className={cn(
                    "ml-2 text-sm font-medium",
                    inputMethod === "file"
                      ? "text-white"
                      : isDark
                      ? "text-gray-400"
                      : "text-gray-600"
                  )}
                >
                  File Upload
                </Text>
              </TouchableOpacity>
            </View>

            {/* URL Input */}
            {inputMethod === "url" && (
              <View className="mb-4">
                <TextInput
                  className={cn(
                    "border rounded-lg p-3 text-base",
                    isDark
                      ? "border-gray-600 bg-gray-800 text-white"
                      : "border-gray-300 bg-white text-gray-900"
                  )}
                  placeholder="Enter direct audio file URL (MP3, WAV, M4A, etc.)..."
                  placeholderTextColor={isDark ? "#9CA3AF" : "#6B7280"}
                  value={audioUrl}
                  onChangeText={setAudioUrl}
                  keyboardType="url"
                  autoCapitalize="none"
                  autoCorrect={false}
                />
                <Text
                  className={cn(
                    "text-xs mt-2",
                    isDark ? "text-gray-400" : "text-gray-500"
                  )}
                >
                  Direct links to audio files (e.g.,
                  https://example.com/audio.mp3)
                </Text>
              </View>
            )}

            {/* File Upload */}
            {inputMethod === "file" && (
              <View>
                <TouchableOpacity
                  className={cn(
                    "border-2 border-dashed rounded-lg p-6 items-center",
                    selectedFile && !selectedFile.canceled
                      ? "border-green-500 bg-green-500/10"
                      : isDark
                      ? "border-gray-600"
                      : "border-gray-300"
                  )}
                  onPress={selectAudioFile}
                  activeOpacity={0.7}
                >
                  <Upload
                    size={32}
                    color={
                      selectedFile && !selectedFile.canceled
                        ? "#10B981"
                        : isDark
                        ? "#9CA3AF"
                        : "#6B7280"
                    }
                  />
                  <Text
                    className={cn(
                      "text-base font-medium mt-2",
                      selectedFile && !selectedFile.canceled
                        ? "text-green-600"
                        : isDark
                        ? "text-white"
                        : "text-gray-900"
                    )}
                  >
                    {selectedFile && !selectedFile.canceled
                      ? "File Selected"
                      : "Choose Audio File"}
                  </Text>
                  <Text
                    className={cn(
                      "text-sm mt-1",
                      isDark ? "text-gray-400" : "text-gray-500"
                    )}
                  >
                    {selectedFile &&
                    !selectedFile.canceled &&
                    selectedFile.assets
                      ? `${selectedFile.assets[0].name} (${(
                          selectedFile.assets[0].size! /
                          1024 /
                          1024
                        ).toFixed(1)}MB)`
                      : "MP3, WAV, M4A, AAC, OGG, FLAC supported (max 50MB)"}
                  </Text>
                </TouchableOpacity>
              </View>
            )}

            {/* Verify Button for URL/File */}
            {(inputMethod === "url" && audioUrl.trim()) ||
            (inputMethod === "file" &&
              selectedFile &&
              !selectedFile.canceled) ? (
              <TouchableOpacity
                className={cn(
                  "rounded-lg py-3 px-6 mt-4 flex-row items-center justify-center",
                  isProcessingUrl || isProcessingFile
                    ? "bg-gray-400"
                    : "bg-blue-500"
                )}
                onPress={
                  inputMethod === "url"
                    ? processUrlVerification
                    : processFileVerification
                }
                disabled={isProcessingUrl || isProcessingFile}
                activeOpacity={0.7}
              >
                {(isProcessingUrl || isProcessingFile) && (
                  <ActivityIndicator
                    size="small"
                    color="#FFFFFF"
                    style={{ marginRight: 8 }}
                  />
                )}
                <Text className="text-white font-medium text-center">
                  {isProcessingUrl || isProcessingFile
                    ? "Processing..."
                    : `Verify with ${inputMethod === "url" ? "URL" : "File"}`}
                </Text>
              </TouchableOpacity>
            ) : null}
          </View>

          {/* Voice Verification Section */}
          {inputMethod === "microphone" && (
            <View
              className={cn(
                "mb-6 p-5 rounded-2xl",
                isDark ? "bg-gray-900/50" : "bg-white/70"
              )}
            >
              <View className="flex-row justify-between items-center mb-6">
                <Text
                  className={cn(
                    "text-xl font-bold",
                    isDark ? "text-white" : "text-gray-900"
                  )}
                >
                  Ready to Verify
                </Text>
                <View
                  className={cn(
                    "px-2.5 py-1 rounded-lg",
                    state.status === "error"
                      ? "bg-red-500"
                      : state.status === "completed"
                      ? "bg-green-500"
                      : state.status === "recording"
                      ? "bg-orange-500"
                      : state.status === "processing"
                      ? "bg-blue-500"
                      : isDark
                      ? "bg-gray-700"
                      : "bg-gray-200"
                  )}
                >
                  <Text
                    className={cn(
                      "text-xs font-semibold uppercase tracking-wide",
                      state.status === "idle"
                        ? isDark
                          ? "text-gray-400"
                          : "text-gray-600"
                        : "text-white"
                    )}
                  >
                    {state.status === "idle"
                      ? "Ready"
                      : state.status === "recording"
                      ? "Recording"
                      : state.status === "processing"
                      ? "Processing"
                      : state.status === "completed"
                      ? "Complete"
                      : "Error"}
                  </Text>
                </View>
              </View>

              <View className="items-center py-8">
                <View
                  style={{
                    width: 200,
                    height: 200,
                    justifyContent: "center",
                    alignItems: "center",
                  }}
                >
                  {/* Ripple waves during recording */}
                  <View
                    className="absolute"
                    style={{
                      width: 200,
                      height: 200,
                      justifyContent: "center",
                      alignItems: "center",
                    }}
                  >
                    {[1, 2, 3, 4].map((index) => (
                      <Animated.View
                        key={index}
                        className="absolute rounded-full border-2"
                        style={[
                          {
                            width: 120 + index * 20,
                            height: 120 + index * 20,
                            borderColor: state.isRecording
                              ? `rgba(239, 68, 68, ${0.4 / index})`
                              : "transparent",
                            transform: [
                              {
                                scale: waveAnimation.interpolate({
                                  inputRange: [0, 1],
                                  outputRange: [0.8, 1.2 + index * 0.1],
                                }),
                              },
                            ],
                            opacity: waveAnimation.interpolate({
                              inputRange: [0, 1],
                              outputRange: [0.6, 0],
                            }),
                          },
                        ]}
                      />
                    ))}
                  </View>

                  {/* Main record button with professional styling */}
                  <Animated.View
                    style={[
                      {
                        transform: [{ scale: pulseAnimation }],
                        zIndex: 10,
                      },
                    ]}
                  >
                    <TouchableOpacity
                      onPress={
                        state.isRecording
                          ? () => stopRecording(false)
                          : startRecording
                      }
                      disabled={state.isProcessing}
                      activeOpacity={0.8}
                      style={{
                        width: 120,
                        height: 120,
                        borderRadius: 60,
                        justifyContent: "center",
                        alignItems: "center",
                        backgroundColor: state.isRecording
                          ? "#EF4444"
                          : state.isProcessing
                          ? "#3B82F6"
                          : "#10B981",
                        shadowColor: "#000",
                        shadowOffset: {
                          width: 0,
                          height: 8,
                        },
                        shadowOpacity: 0.25,
                        shadowRadius: 12,
                        elevation: 12,
                        borderWidth: 4,
                        borderColor: state.isRecording
                          ? "#DC2626"
                          : state.isProcessing
                          ? "#2563EB"
                          : "#059669",
                      }}
                    >
                      {state.isProcessing ? (
                        <ActivityIndicator size="large" color="#ffffff" />
                      ) : (
                        <View className="items-center justify-center">
                          {state.isRecording ? (
                            <View
                              style={{
                                width: 24,
                                height: 24,
                                backgroundColor: "#FFFFFF",
                                borderRadius: 3,
                              }}
                            />
                          ) : (
                            <View
                              style={{
                                width: 28,
                                height: 28,
                                backgroundColor: "#FFFFFF",
                                borderRadius: 14,
                                borderWidth: 3,
                                borderColor: "transparent",
                              }}
                            />
                          )}
                        </View>
                      )}
                    </TouchableOpacity>
                  </Animated.View>

                  {/* Recording indicator ring */}
                  {state.isRecording && (
                    <Animated.View
                      className="absolute"
                      style={{
                        width: 140,
                        height: 140,
                        borderRadius: 70,
                        borderWidth: 3,
                        borderColor: "#EF4444",
                        opacity: pulseAnimation.interpolate({
                          inputRange: [1, 1.1],
                          outputRange: [0.3, 0.7],
                        }),
                        zIndex: 5,
                      }}
                    />
                  )}
                </View>

                <View className="flex-row items-center justify-center mb-4">
                  <View
                    className={cn(
                      "px-4 py-2 rounded-xl",
                      state.isRecording
                        ? "bg-red-500/10"
                        : isDark
                        ? "bg-gray-800"
                        : "bg-gray-100"
                    )}
                  >
                    <Text
                      className={cn(
                        "text-4xl font-bold font-mono",
                        state.isRecording
                          ? "text-red-500"
                          : isDark
                          ? "text-white"
                          : "text-gray-900"
                      )}
                    >
                      {formatTime(state.recordingTime)}
                    </Text>
                  </View>
                  <Text className="text-lg font-medium ml-3 text-gray-500">
                    / 00:30
                  </Text>
                </View>

                <Text
                  className={cn(
                    "text-center text-sm leading-4 mb-4",
                    isDark ? "text-gray-400" : "text-gray-600"
                  )}
                >
                  {state.isRecording
                    ? "Speak clearly • Recording in progress"
                    : "Tap the microphone to start recording"}
                </Text>

                {state.isRecording && (
                  <TouchableOpacity
                    onPress={() => stopRecording(true)}
                    className="border border-red-500 px-4 py-2 rounded-lg mb-4"
                    activeOpacity={0.7}
                  >
                    <Text className="text-red-500 font-medium text-center">
                      Cancel Recording
                    </Text>
                  </TouchableOpacity>
                )}

                {state.status === "completed" && (
                  <View className="items-center">
                    <TouchableOpacity
                      onPress={resetToInitialState}
                      className="px-8 py-3.5 bg-blue-500 rounded-lg"
                      activeOpacity={0.7}
                    >
                      <Text className="text-white font-medium text-center">
                        Verify Again
                      </Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>
            </View>
          )}
        </View>
      </View>

      {/* Info Modal */}
      <Modal
        visible={showInfoModal}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setShowInfoModal(false)}
      >
        <Pressable
          className="flex-1 bg-black/60 justify-center items-center p-5"
          onPress={() => setShowInfoModal(false)}
        >
          <View
            className={cn(
              "rounded-3xl p-6 w-full max-w-sm max-h-4/5",
              isDark ? "bg-gray-900" : "bg-white"
            )}
          >
            <Text
              className={cn(
                "text-xl font-bold mb-4 text-center",
                isDark ? "text-white" : "text-gray-900"
              )}
            >
              VoxMind Voice Verification
            </Text>
            <Text className="text-base text-gray-500 mb-6 leading-6">
              • Advanced voice biometric technology for secure identity
              verification{"\n"}• Real-time voice recording and processing{"\n"}
              • Machine learning algorithms for high accuracy{"\n"}• Secure
              enrollment and verification workflow{"\n"}• Cross-platform
              compatibility and reliability
            </Text>
            <TouchableOpacity
              onPress={() => setShowInfoModal(false)}
              className="h-13 px-4 py-3 bg-blue-500 rounded-lg"
              activeOpacity={0.7}
            >
              <Text className="text-white font-medium text-center">Got it</Text>
            </TouchableOpacity>
          </View>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}
