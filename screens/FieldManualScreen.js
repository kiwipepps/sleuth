import React, { useState } from 'react';
import { View, ScrollView, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { TopBar, Txt, Label, Button, Stamp } from '../components/ui';
import TutorialModal from '../components/TutorialModal';
import { BRIEFING } from '../constants/briefing';
import { colors, fonts, space, radius } from '../theme';

// How to play, as a page you can scan. Opened from the manual button on Home.
export default function FieldManualScreen() {
    const insets = useSafeAreaInsets();
    const router = useRouter();
    const [briefing, setBriefing] = useState(false);

    return (
        <View style={[styles.container, { paddingTop: insets.top }]}>
            <TopBar onBack={() => router.back()} backLabel="Back" right={<Stamp tone="danger" tilt={4}>Eyes only</Stamp>} />
            <View style={styles.titleBlock}>
                <Label>How to play</Label>
                <Txt variant="title" accessibilityRole="header">Field manual</Txt>
            </View>
            <ScrollView contentContainerStyle={[styles.body, { paddingBottom: Math.max(insets.bottom, 20) + 10 }]}>
                {BRIEFING.map((s) => (
                    <View key={s.id} style={styles.section} accessible accessibilityLabel={`${s.id}. ${s.title}. ${s.long}`}>
                        <Txt style={styles.num}>{s.id.padStart(2, '0')}</Txt>
                        <View style={{ flex: 1, gap: 4 }}>
                            <Txt variant="subheading">{s.title}</Txt>
                            <Txt variant="small" color={colors.textDim}>{s.long}</Txt>
                        </View>
                    </View>
                ))}
                <Button title="Replay the briefing" icon="play-outline" variant="secondary" onPress={() => setBriefing(true)} style={{ marginTop: space.sm }} />
            </ScrollView>
            <TutorialModal visible={briefing} onClose={() => setBriefing(false)} />
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.bg },
    titleBlock: { paddingHorizontal: space.xl, paddingTop: space.md, gap: 4 },
    body: { padding: space.xl, gap: 12 },
    section: { flexDirection: 'row', gap: 14, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, padding: 16 },
    num: { fontFamily: fonts.monoSemibold, fontSize: 16, lineHeight: 22, color: colors.accent, width: 26 },
});
