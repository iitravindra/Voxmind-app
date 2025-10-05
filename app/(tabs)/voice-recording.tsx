import React, { useEffect, useRef, useState } from "react";
import {
  Text,
  View,
  ActivityIndicator,
  Alert,
  Animated,
  TouchableOpacity,
  Modal,
  Pressable,
} from "react-native";
import { useColorScheme } from "@/hooks/useColorScheme";
// TODO: Migrate from expo-av to expo-audio in SDK 54+
import { Audio } from "expo-av";
import { useRouter } from "expo-router";
import * as Haptics from 'expo-haptics';
import { SafeAreaView } from "react-native-safe-area-context";
import { VoiceAPIClient, VoiceAPIError } from "../../services/voice-api-client";
import {
  DEFAULT_USER_CONFIG,
  VOICE_API_CONFIG,
  generateUUID,
} from "../../services/voice-config";
import { cn } from "@/lib/utils";
import { Info } from "lucide-react-native";

interface VoiceRecordingState {
  recording: Audio.Recording | null;
  isRecording: boolean;
  recordingTime: number;
  isProcessing: boolean;
  status: "idle" | "recording" | "processing" | "completed" | "error";
  completedResponse?: any;
}

export default function VoiceRecordingScreen() {
  const [state, setState] = useState<VoiceRecordingState>({
    recording: null,
    isRecording: false,
    recordingTime: 0,
    isProcessing: false,
    status: "idle",
    completedResponse: undefined,
  });

  const [currentExternalId] = useState(() => generateUUID());
  const [showInfoModal, setShowInfoModal] = useState(false);

  const router = useRouter();
  const timeoutRef = useRef<number | null>(null);
  const intervalRef = useRef<number | null>(null);
  const pulseAnimation = useRef(new Animated.Value(1)).current;
  const progressAnimation = useRef(new Animated.Value(0)).current;
  const waveAnimation = useRef(new Animated.Value(0)).current;
  const voiceClientRef = useRef<VoiceAPIClient | null>(null);

  const colorScheme = useColorScheme();
  const isDark = colorScheme === "dark";

  // Initialize Voice API client
  useEffect(() => {
    try {
      voiceClientRef.current = new VoiceAPIClient(VOICE_API_CONFIG);
      console.log("[VoiceRecording] Voice API client initialized");

      // Perform health check
      VoiceAPIClient.healthCheck(VOICE_API_CONFIG.baseUrl).then((isHealthy) => {
        if (!isHealthy) {
          console.warn("[VoiceRecording] API health check failed");
        } else {
          console.log("[VoiceRecording] API health check passed");
        }
      });
    } catch (error) {
      console.error(
        "[VoiceRecording] Failed to initialize Voice API client:",
        error
      );
    }

    return () => {
      // Cleanup
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
      }
      if (voiceClientRef.current) {
        voiceClientRef.current.cancel();
      }
    };
  }, []);

  // Animation effects
  useEffect(() => {
    if (state.isRecording) {
      // Pulse animation for the record button
      Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnimation, {
            toValue: 1.15,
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

      // Progress animation
      Animated.timing(progressAnimation, {
        toValue: 1,
        duration: 30000,
        useNativeDriver: false,
      }).start();

      // Wave animation for visual feedback
      Animated.loop(
        Animated.timing(waveAnimation, {
          toValue: 1,
          duration: 2000,
          useNativeDriver: true,
        })
      ).start();
    } else {
      pulseAnimation.setValue(1);
      progressAnimation.setValue(0);
      waveAnimation.setValue(0);
    }
  }, [state.isRecording, pulseAnimation, progressAnimation, waveAnimation]);

  // Processing animation
  useEffect(() => {
    if (state.isProcessing) {
      Animated.loop(
        Animated.timing(pulseAnimation, {
          toValue: 1.1,
          duration: 800,
          useNativeDriver: true,
        })
      ).start();
    } else if (!state.isRecording) {
      pulseAnimation.setValue(1);
    }
  }, [state.isProcessing, state.isRecording, pulseAnimation]);

  const updateState = (updates: Partial<VoiceRecordingState>) => {
    setState((prev) => ({ ...prev, ...updates }));
  };

  const startRecording = async () => {
    try {
      // Haptic feedback for button press
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

      console.log("[VoiceRecording] Requesting microphone permissions");
      const { status } = await Audio.requestPermissionsAsync();
      if (status !== "granted") {
        Alert.alert(
          "Permission Required",
          "Please grant microphone permission to record audio."
        );
        return;
      }

      console.log("[VoiceRecording] Setting audio mode");
      await Audio.setAudioModeAsync({
        allowsRecordingIOS: true,
        playsInSilentModeIOS: true,
      });

      console.log("[VoiceRecording] Creating recording");
      const { recording } = await Audio.Recording.createAsync(
        Audio.RecordingOptionsPresets.HIGH_QUALITY
      );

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
      }, 1000) as unknown as number;

      // Auto-stop after 30 seconds
      timeoutRef.current = setTimeout(async () => {
        await stopRecording(true);
      }, 30000) as unknown as number;

      console.log("[VoiceRecording] Recording started");
    } catch (err) {
      console.error("[VoiceRecording] Failed to start recording:", err);
      updateState({ status: "error" });
      Alert.alert(
        "Recording Error",
        "Failed to start recording. Please try again."
      );
    }
  };

  const stopRecording = async (autoStop: boolean = false) => {
    if (!state.recording) return;

    try {
      // Haptic feedback for stop action
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

      console.log(
        `[VoiceRecording] Stopping recording ${
          autoStop ? "(auto)" : "(manual)"
        }`
      );

      updateState({
        isRecording: false,
        isProcessing: true,
        status: "processing",
      });

      // Clear timers
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
        timeoutRef.current = null;
      }

      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }

      // Stop recording
      await state.recording.stopAndUnloadAsync();
      const uri = state.recording.getURI();

      updateState({ recording: null });

      if (uri) {
        console.log("[VoiceRecording] Recording URI obtained:", uri);
        await processVoiceEnrollment(uri);
      } else {
        throw new Error("Failed to get recording URI");
      }
    } catch (err) {
      console.error("[VoiceRecording] Failed to stop recording:", err);
      updateState({
        isProcessing: false,
        status: "error",
      });
      Alert.alert(
        "Recording Error",
        "Failed to stop recording. Please try again."
      );
    }
  };

  const processVoiceEnrollment = async (audioUri: string) => {
    if (!voiceClientRef.current) {
      throw new Error("Voice API client not initialized");
    }

    try {
      console.log("[VoiceRecording] Processing voice enrollment");

      // Use the robust API client with automatic conversion and validation
      const response = await voiceClientRef.current.enrollFromAudioUri(
        audioUri,
        currentExternalId,
        {
          deviceFingerprint: DEFAULT_USER_CONFIG.device_fingerprint,
          deviceType: DEFAULT_USER_CONFIG.device_type,
          language: DEFAULT_USER_CONFIG.language,
        }
      );

      console.log("[VoiceRecording] Enrollment successful:", response);

      updateState({
        isProcessing: false,
        status: "completed",
      });

      // Store the response for manual navigation
      const responseParam = JSON.stringify({
        success: response.success,
        message: "Voice enrollment completed successfully",
        data: response.data,
        type: "enrollment",
        enrollmentDetails: {
          external_id: currentExternalId,
          recording_duration: state.recordingTime,
          processing_time: Date.now(),
        },
      });

      // Show success state and buttons briefly, then auto-navigate
      setTimeout(() => {
        router.push({
          pathname: "/(tabs)/results",
          params: {
            response: responseParam,
            type: "enrollment",
          },
        });
      }, 3000); // 3 second delay to show retry buttons
    } catch (error) {
      console.error("[VoiceRecording] Voice enrollment failed:", error);

      updateState({
        isProcessing: false,
        status: "error",
      });

      let errorMessage = "Voice enrollment failed. Please try again.";

      if (error instanceof VoiceAPIError) {
        switch (error.code) {
          case "INVALID_AUDIO_DATA":
            errorMessage =
              "Invalid audio recording. Please ensure you speak clearly.";
            break;
          case "TIMEOUT":
            errorMessage =
              "Request timed out. Please check your internet connection.";
            break;
          case "INVALID_CONFIG":
            errorMessage = "Configuration error. Please contact support.";
            break;
          default:
            errorMessage = `Enrollment failed: ${
              (error as any)?.message || "Unknown error"
            }`;
        }
      } else if (
        (error as any)?.message?.includes("network") ||
        (error as any)?.message?.includes("fetch")
      ) {
        errorMessage = "Network error. Please check your internet connection.";
      }

      // Navigate to results with error
      router.push({
        pathname: "/(tabs)/results",
        params: {
          error: errorMessage,
          type: "enrollment",
        },
      });
    }
  };

  const cancelRecording = async () => {
    if (state.recording) {
      try {
        console.log("[VoiceRecording] Cancelling recording");

        await state.recording.stopAndUnloadAsync();

        // Clear timers
        if (timeoutRef.current) {
          clearTimeout(timeoutRef.current);
          timeoutRef.current = null;
        }

        if (intervalRef.current) {
          clearInterval(intervalRef.current);
          intervalRef.current = null;
        }

        updateState({
          recording: null,
          isRecording: false,
          isProcessing: false,
          recordingTime: 0,
          status: "idle",
        });

        console.log("[VoiceRecording] Recording cancelled");
      } catch (error) {
        console.error("[VoiceRecording] Error cancelling recording:", error);
      }
    }
  };

  const formatTime = (seconds: number): string => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, "0")}:${secs
      .toString()
      .padStart(2, "0")}`;
  };


  const getInstructionText = (): string => {
    if (state.isRecording || state.isProcessing) {
      return "";
    }
    return "Speak clearly • Quiet environment • Up to 30 seconds";
  };


  const canInteract = (): boolean => {
    return !state.isProcessing && state.status !== "completed";
  };

  const resetToInitialState = () => {
    updateState({
      recording: null,
      isRecording: false,
      recordingTime: 0,
      isProcessing: false,
      status: "idle",
      completedResponse: undefined,
    });
  };


  const viewResults = () => {
    if (state.completedResponse) {
      router.push({
        pathname: "/(tabs)/results",
        params: {
          response: state.completedResponse,
          type: "enrollment",
        },
      });
    }
  };

  return (
    <SafeAreaView className="flex-1" edges={["top"]}>
      <View className={cn("flex-1 px-4", isDark ? "bg-black" : "bg-gray-50")}>
        <View className="items-center pt-12 pb-8">
          <View className="flex-row items-center justify-center w-full relative mb-2">
            <Text className={cn("text-3xl font-bold text-center", isDark ? "text-white" : "text-gray-900")}>
              Voice Enrollment
            </Text>
            <TouchableOpacity
              className="absolute right-0 p-3 rounded-full bg-blue-500/10"
              onPress={() => setShowInfoModal(true)}
              activeOpacity={0.7}
            >
              <Info size={20} color={isDark ? "#60A5FA" : "#3B82F6"} />
            </TouchableOpacity>
          </View>
          <Text className={cn("text-lg text-center font-medium", isDark ? "text-gray-300" : "text-gray-600")}>
            Create your voice biometric profile
          </Text>
        </View>

        {/* Recording Section */}
        <View className={cn("mt-8 mb-6 p-6 rounded-2xl", isDark ? "bg-gray-900/50" : "bg-white/70")}>
          <View className="flex-row justify-between items-center mb-6">
            <Text className={cn("text-xl font-bold", isDark ? "text-white" : "text-gray-900")}>
              Voice Recording
            </Text>
            <View className={cn(
              "px-2.5 py-1 rounded-lg",
              state.status === "error" ? "bg-red-500" :
              state.status === "completed" ? "bg-green-500" :
              state.status === "recording" ? "bg-orange-500" :
              state.status === "processing" ? "bg-blue-500" :
              isDark ? "bg-gray-700" : "bg-gray-200"
            )}>
              <Text className={cn(
                "text-xs font-semibold uppercase tracking-wide",
                state.status === "idle" ? (isDark ? "text-gray-400" : "text-gray-600") : "text-white"
              )}>
                {state.status === "idle" ? "Ready" :
                 state.status === "recording" ? "Recording" :
                 state.status === "processing" ? "Processing" :
                 state.status === "completed" ? "Complete" :
                 "Error"}
              </Text>
            </View>
          </View>

            <View className="items-center py-2">
              <View style={{ width: 200, height: 200, justifyContent: 'center', alignItems: 'center' }}>
                {/* Ripple waves during recording */}
                <View className="absolute" style={{ width: 200, height: 200, justifyContent: 'center', alignItems: 'center' }}>
                  {[1, 2, 3, 4].map((index) => (
                    <Animated.View
                      key={index}
                      className="absolute rounded-full border-2"
                      style={[
                        {
                          width: 120 + index * 25,
                          height: 120 + index * 25,
                          borderColor: state.isRecording
                            ? `rgba(239, 68, 68, ${0.4 / index})`
                            : "transparent",
                          transform: [
                            {
                              scale: waveAnimation.interpolate({
                                inputRange: [0, 1],
                                outputRange: [0.8, 1.3 + index * 0.1],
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
                {state.isProcessing ? (
                  <View
                    style={{
                      width: 120,
                      height: 120,
                      borderRadius: 60,
                      backgroundColor: '#3B82F6',
                      justifyContent: 'center',
                      alignItems: 'center',
                      shadowColor: '#000',
                      shadowOffset: { width: 0, height: 8 },
                      shadowOpacity: 0.25,
                      shadowRadius: 12,
                      elevation: 12,
                      borderWidth: 4,
                      borderColor: '#2563EB',
                      zIndex: 10,
                    }}
                  >
                    <ActivityIndicator size="large" color="#ffffff" />
                    <Text className={cn("text-sm font-semibold text-center text-white mt-2")}>
                      Processing...
                    </Text>
                  </View>
                ) : (
                  <Animated.View
                    style={[{
                      transform: [{ scale: pulseAnimation }],
                      opacity: canInteract() ? 1 : 0.6,
                      zIndex: 10,
                    }]}
                  >
                    <TouchableOpacity
                      onPress={
                        state.isRecording
                          ? () => stopRecording(false)
                          : () => startRecording()
                      }
                      disabled={!canInteract()}
                      activeOpacity={0.8}
                      style={{
                        width: 120,
                        height: 120,
                        borderRadius: 60,
                        justifyContent: 'center',
                        alignItems: 'center',
                        backgroundColor: state.isRecording ? '#EF4444' : '#10B981',
                        shadowColor: '#000',
                        shadowOffset: {
                          width: 0,
                          height: 8,
                        },
                        shadowOpacity: 0.25,
                        shadowRadius: 12,
                        elevation: 12,
                        borderWidth: 4,
                        borderColor: state.isRecording ? '#DC2626' : '#059669',
                      }}
                    >
                      <View className="items-center justify-center">
                        {state.isRecording ? (
                          <View
                            style={{
                              width: 24,
                              height: 24,
                              backgroundColor: '#FFFFFF',
                              borderRadius: 3,
                            }}
                          />
                        ) : (
                          <View
                            style={{
                              width: 28,
                              height: 28,
                              backgroundColor: '#FFFFFF',
                              borderRadius: 14,
                              borderWidth: 3,
                              borderColor: 'transparent',
                            }}
                          />
                        )}
                      </View>
                    </TouchableOpacity>
                  </Animated.View>
                )}

                {/* Recording indicator ring */}
                {state.isRecording && (
                  <Animated.View
                    className="absolute"
                    style={{
                      width: 140,
                      height: 140,
                      borderRadius: 70,
                      borderWidth: 3,
                      borderColor: '#EF4444',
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
                <View className={cn(
                  "px-4 py-2 rounded-xl",
                  state.isRecording ? "bg-red-500/10" : isDark ? "bg-gray-800" : "bg-gray-100"
                )}>
                  <Text
                    className={cn(
                      "text-3xl font-bold font-mono text-center",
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
                <Text className={cn("text-base font-medium ml-3", isDark ? "text-gray-500" : "text-gray-600")}>
                  / 00:30
                </Text>
              </View>

              <Text className={cn("text-center text-sm leading-4 mb-4", isDark ? "text-gray-400" : "text-gray-600")}>
                {state.isRecording
                  ? "Speak clearly • Recording in progress"
                  : "Tap the microphone to start recording"}
              </Text>

              {/* Cancel button for active recording */}
              {state.isRecording && (
                <TouchableOpacity
                  onPress={cancelRecording}
                  className="px-4 py-2 border border-red-500 rounded-lg"
                  activeOpacity={0.7}
                >
                  <Text className="text-red-500 font-medium text-center">Cancel Recording</Text>
                </TouchableOpacity>
              )}
            </View>
        </View>

        {/* Action Section */}
        <View className={cn("mb-6 p-6 rounded-2xl", isDark ? "bg-gray-900/50" : "bg-white/70")}>
            {getInstructionText() && (
              <Text className={cn("text-center text-sm leading-5 font-normal mb-5", isDark ? "text-gray-400" : "text-gray-500")}>
                {getInstructionText()}
              </Text>
            )}

            {/* Action buttons when enrollment is completed */}
            {state.status === "completed" && (
              <View className="flex-row justify-center items-center gap-3">
                <TouchableOpacity
                  onPress={resetToInitialState}
                  className="flex-1 max-w-35 px-4 py-3 bg-blue-500 rounded-lg"
                  activeOpacity={0.7}
                >
                  <Text className="text-white font-medium text-center">Enroll Again</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={viewResults}
                  className="flex-1 max-w-35 px-4 py-3 bg-green-500 rounded-lg"
                  activeOpacity={0.7}
                >
                  <Text className="text-white font-medium text-center">View Results</Text>
                </TouchableOpacity>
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
        <Pressable className="flex-1 bg-black/50 justify-center items-center p-5" onPress={() => setShowInfoModal(false)}>
          <View className={cn("rounded-2xl p-6 w-full max-w-sm", isDark ? "bg-gray-900" : "bg-white")}>
            <Text className={cn("text-xl font-semibold mb-4 text-center", isDark ? "text-white" : "text-gray-900")}>
              Voice Enrollment Process
            </Text>
            <Text className={cn("text-base leading-6 mb-5", isDark ? "text-gray-300" : "text-gray-600")}>
              • Voice enrollment creates your unique biometric profile{"\n"}
              • Speak naturally for 10-30 seconds in a quiet environment{"\n"}
              • Your voice data is securely processed and stored{"\n"}
              • This profile will be used for future voice verification{"\n"}
              • You can create multiple enrollments for better accuracy
            </Text>
            <TouchableOpacity
              onPress={() => setShowInfoModal(false)}
              className="h-12 px-4 py-3 bg-blue-500 rounded-lg"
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

