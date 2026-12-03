import { LinearGradient } from 'expo-linear-gradient';
import * as Location from 'expo-location';
import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Card, Row, SectionHeader, Title } from '@/components/ui';
import { guides } from '@/data/trips';
import { useFeedback } from '@/lib/feedback';
import { fonts, useTheme } from '@/lib/theme';

type Here = { place: string; latitude: number; longitude: number; accuracy: number | null };

/**
 * City guides: a search field (the drawn keyboard, a `search` return key, dismissed on drag), where the phone is
 * (the location plugin's position and its preset places' geocoding), and guides that open in a WebView.
 */
export default function Explore() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const feedback = useFeedback();
  const [query, setQuery] = useState('');
  const [here, setHere] = useState<Here | null>(null);
  const [locating, setLocating] = useState(false);

  const locate = async () => {
    setLocating(true);
    try {
      const { granted } = await Location.requestForegroundPermissionsAsync();
      if (!granted) return feedback.error('Location permission was denied');
      const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const [address] = await Location.reverseGeocodeAsync(position.coords).catch(() => []);
      setHere({
        place: address ? [address.city ?? address.district, address.country].filter(Boolean).join(', ') : 'Somewhere',
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
        accuracy: position.coords.accuracy,
      });
      feedback.tap();
    } catch (error) {
      feedback.error((error as Error).message);
    } finally {
      setLocating(false);
    }
  };

  const results = guides.filter((guide) => `${guide.city} ${guide.blurb}`.toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <ScrollView
      testID="explore-scroll"
      style={{ backgroundColor: theme.background }}
      keyboardDismissMode="on-drag"
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ paddingTop: insets.top + 12, paddingLeft: insets.left + 16, paddingRight: insets.right + 16, paddingBottom: insets.bottom + 100 }}>
      <Title>Explore</Title>
      <View style={[styles.search, { backgroundColor: theme.card, borderColor: theme.border }]}>
        <SymbolView name="magnifyingglass" size={18} tintColor={theme.muted} />
        <TextInput
          testID="explore-search"
          value={query}
          onChangeText={setQuery}
          placeholder="Search cities and guides"
          placeholderTextColor={theme.muted}
          returnKeyType="search"
          autoCorrect={false}
          clearButtonMode="while-editing"
          onSubmitEditing={() => Keyboard.dismiss()}
          style={[styles.searchField, { color: theme.text }]}
        />
      </View>

      <SectionHeader>Near you</SectionHeader>
      <Card>
        <Row
          testID="explore-locate"
          icon="location.fill"
          label={here ? here.place : locating ? 'Finding you…' : 'Use my location'}
          value={here ? `±${Math.round(here.accuracy ?? 0)} m` : undefined}
          onPress={locate}
          last={!here}
        />
        {here && (
          <Animated.View entering={FadeIn}>
            <Row testID="explore-coords" icon="scope" label="Coordinates" value={`${here.latitude.toFixed(4)}, ${here.longitude.toFixed(4)}`} tint="#5B5BD6" last />
          </Animated.View>
        )}
      </Card>

      <SectionHeader>Guides</SectionHeader>
      <View style={styles.grid}>
        {results.map((guide, index) => (
          <Animated.View key={guide.slug} entering={FadeInDown.delay(index * 60)} style={styles.cell}>
            <Pressable testID={`guide-${guide.slug}`} onPress={() => router.push({ pathname: '/guide/[slug]', params: { slug: guide.slug } })} style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}>
              <LinearGradient colors={guide.colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.guide}>
                <Text style={styles.guideCity}>{guide.city}</Text>
                <Text style={styles.guideBlurb} numberOfLines={2}>
                  {guide.blurb}
                </Text>
              </LinearGradient>
            </Pressable>
          </Animated.View>
        ))}
      </View>
      {results.length === 0 && <Text style={{ color: theme.muted, textAlign: 'center', marginTop: 24 }}>No guides for “{query}” yet.</Text>}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderRadius: 14, paddingHorizontal: 12, marginTop: 14, height: 46 },
  searchField: { flex: 1, fontSize: 17, height: '100%' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -6 },
  cell: { width: '50%', padding: 6 },
  guide: { height: 150, borderRadius: 20, padding: 14, justifyContent: 'flex-end' },
  guideCity: { color: '#fff', fontFamily: fonts.heading, fontSize: 22 },
  guideBlurb: { color: 'rgba(255,255,255,0.9)', fontSize: 13, marginTop: 2 },
});
