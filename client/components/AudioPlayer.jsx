import React, { useState } from 'react';
import {
  View,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Share,
} from 'react-native';
import tw from 'twrnc';
import Slider from '@react-native-community/slider';
import { Image } from 'expo-image';
import { useSegments } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { ThemedView } from '@/components/ThemedView';
import { ThemedText } from '@/components/ThemedText';
import { useAudio } from '@/context/AudioContext';

// Default height of React Navigation's JS bottom tab bar (without the
// safe-area inset, which is added separately via useSafeAreaInsets).
const TAB_BAR_HEIGHT = 49;

const AudioPlayer = ({ bottomOffset, onCloseExpand }) => {
  const {
    audioDetails,
    isPlaying,
    loading,
    positionMillis,
    durationMillis,
    playbackRate,
    pause,
    resume,
    stopAndUnload,
    seekTo,
    setRate,
  } = useAudio();

  const [isExpanded, setIsExpanded] = useState(false);
  const insets = useSafeAreaInsets();
  const segments = useSegments();

  // Standard mini-player placement: sit directly above the tab bar when a
  // tab screen is visible, otherwise flush to the bottom of the screen.
  const isInTabs = segments[0] === '(tabs)';
  const miniPlayerBottom =
    typeof bottomOffset === 'number'
      ? bottomOffset
      : isInTabs
        ? TAB_BAR_HEIGHT + insets.bottom
        : insets.bottom;

  // AudioPlayerWrapper unmounts this component whenever audioDetails becomes
  // null, so the expanded state resets naturally without an effect.

  if (!audioDetails) return null;

  const { chapterTitle, book } = audioDetails;

  const togglePlay = async () => {
    if (loading) return;
    if (isPlaying) {
      await pause();
    } else {
      await resume();
    }
  };

  const handleSeek = async (value) => {
    await seekTo(value);
  };

  const skipForward = async () => {
    const newPos = Math.min(positionMillis + 10000, durationMillis);
    await seekTo(newPos);
  };

  const skipBackward = async () => {
    const newPos = Math.max(positionMillis - 10000, 0);
    await seekTo(newPos);
  };

  const toggleRate = async () => {
    const newRate = playbackRate === 1.0 ? 1.5 : playbackRate === 1.5 ? 2.0 : 1.0;
    await setRate(newRate);
  };

  const handleShare = async () => {
    try {
      await Share.share({
        message: `Listen to this chapter: ${chapterTitle}\n${audioDetails.audioUrl}`,
      });
    } catch (error) {
      console.error('Share error:', error);
    }
  };

  const handleClose = async () => {
    // unload and close player
    await stopAndUnload();
    if (typeof onCloseExpand === 'function') onCloseExpand();
  };

  const formatTime = (ms) => {
    const totalSeconds = Math.floor(ms / 1000) || 0;
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${minutes}:${seconds < 10 ? '0' : ''}${seconds}`;
  };

  return (
    <>
      {isExpanded ? (
        <ThemedView
          style={[
            tw`absolute inset-0 z-50`,
            { backgroundColor: '#070c70', paddingTop: insets.top, paddingBottom: insets.bottom },
          ]}
        >
          <View style={tw`flex-row justify-between items-center px-5 pt-2 pb-1`}>
            <TouchableOpacity onPress={() => setIsExpanded(false)}>
              <MaterialCommunityIcons name="chevron-down" size={40} color="#ff1493" />
            </TouchableOpacity>
            <TouchableOpacity onPress={handleClose}>
              <MaterialCommunityIcons name="close" size={30} color="#ff1493" />
            </TouchableOpacity>
          </View>

          <View style={tw`items-center mt-6`}>
            {book?.bookCover && (
              <Image
                source={{ uri: book.bookCover }}
                style={tw`w-50 h-70 rounded-xl`}
                contentFit="cover"
              />
            )}
          </View>

          <View style={tw`items-center mt-6 px-6`}>
            <ThemedText style={tw`text-xl font-bold text-center text-white`}>{book?.bookName}</ThemedText>
            <ThemedText style={tw`text-base font-bold text-center text-gray-300 mt-1`}>{chapterTitle}</ThemedText>
          </View>

          <View style={tw`flex-row justify-center items-center gap-12 mt-6`}>
            <TouchableOpacity onPress={handleShare}>
              <MaterialCommunityIcons name="share-variant" size={25} color="#ff1493" />
            </TouchableOpacity>

            <TouchableOpacity onPress={toggleRate}>
              <ThemedText style={tw`text-xl font-bold text-[#ff1493]`}>{playbackRate}x</ThemedText>
            </TouchableOpacity>

            {/* <TouchableOpacity onPress={handleDownload}>
              {downloadState?.status === 'downloading' ? (
                <ActivityIndicator />
              ) : downloadState?.status === 'done' ? (
                <MaterialCommunityIcons name="download-circle" size={25} color="#ff1493" />
              ) : (
                <MaterialCommunityIcons name="download" size={25} color="#ff1493" />
              )}
            </TouchableOpacity> */}
          </View>

          <View style={tw`px-5 mt-8`}>
            <Slider
              style={{ width: '100%' }}
              minimumValue={0}
              maximumValue={durationMillis}
              value={positionMillis}
              onSlidingComplete={handleSeek}
              minimumTrackTintColor="#ff1493"
              maximumTrackTintColor="rgba(255,255,255,0.4)"
              thumbTintColor="#ff1493"
            />
            <View style={tw`flex-row justify-between`}>
              <ThemedText style={tw`text-xs text-gray-300`}>{formatTime(positionMillis)}</ThemedText>
              <ThemedText style={tw`text-xs text-gray-300`}>{formatTime(durationMillis)}</ThemedText>
            </View>
          </View>

          <View style={tw`flex-row justify-center items-center mt-2`}>
            <TouchableOpacity onPress={skipBackward}>
              <MaterialCommunityIcons name="rewind-10" size={25} color="#ffffff" />
            </TouchableOpacity>

            <TouchableOpacity onPress={togglePlay} style={tw`px-8`}>
              {loading ? (
                <ActivityIndicator size="large" color="#ff1493" />
              ) : (
                <MaterialCommunityIcons
                  name={isPlaying ? 'pause-circle' : 'play-circle'}
                  size={65}
                  color="#ff1493"
                />
              )}
            </TouchableOpacity>

            <TouchableOpacity onPress={skipForward}>
              <MaterialCommunityIcons name="fast-forward-10" size={25} color="#ffffff" />
            </TouchableOpacity>
          </View>
        </ThemedView>
      ) : (
        <ThemedView style={[tw`absolute left-0 right-0 z-50`, { bottom: miniPlayerBottom }]}>
          <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.75)' }]} />

          <TouchableOpacity
            onPress={() => setIsExpanded(true)}
            style={tw`flex-row items-center px-4 py-3`}
            activeOpacity={0.9}
          >
            {book?.bookCover && (
              <Image
                source={{ uri: book.bookCover }}
                style={tw`w-12 h-12 rounded-lg mr-4`}
                contentFit="cover"
              />
            )}

            <View style={tw`flex-1`}>
              <ThemedText style={tw`font-bold text-white`}>{book?.bookName}</ThemedText>
              <ThemedText numberOfLines={1} style={tw`text-sm text-gray-300`}>
                {chapterTitle}
              </ThemedText>
            </View>

            <View style={tw`flex-row items-center`}>
              <TouchableOpacity
                onPress={togglePlay}
                disabled={loading}
                style={tw`p-1`}
                accessibilityRole="button"
                accessibilityLabel={isPlaying ? 'Pause audiobook' : 'Play audiobook'}
              >
                {loading ? (
                  <ActivityIndicator color="#ff1493" />
                ) : (
                  <MaterialCommunityIcons
                    name={isPlaying ? 'pause' : 'play'}
                    size={40}
                    color="#ff1493"
                  />
                )}
              </TouchableOpacity>

              <TouchableOpacity
                onPress={handleClose}
                style={tw`p-1 ml-2`}
                accessibilityRole="button"
                accessibilityLabel="Close audiobook player"
              >
                <MaterialCommunityIcons name="close" size={28} color="#ff1493" />
              </TouchableOpacity>
            </View>
          </TouchableOpacity>
        </ThemedView>
      )}
    </>
  );
};

export default AudioPlayer;

