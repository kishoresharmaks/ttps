import { SupportedLocale } from '@ttps/shared';
import { useEffect, useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { MobileCatalogueItem } from '../../mobile-api';
import { AppIcon, EmptyState, LoadingView } from '../ui';
import { ActivityCard } from './ActivityCard';
import {
  ACTIVITY_GROUP_CHIPS,
  type ActivityGroup,
  getActivityGroup,
} from './activity-helpers';

const WARM_IVORY = '#FAF6EE';
const SURFACE_WHITE = '#FFFFFF';
const FOREST_GREEN = '#244B35';
const TEXT_PRIMARY = '#18241C';
const TEXT_SECONDARY = '#5C6760';
const HAIRLINE = '#E6DFD1';

export interface ActivitiesDirectoryModalProps {
  open: boolean;
  locale: SupportedLocale;
  activities: MobileCatalogueItem[];
  loading?: boolean;
  districtLabel?: string | null;
  onSelectActivity: (activity: MobileCatalogueItem) => void;
  onClose: () => void;
}

export function ActivitiesDirectoryModal({
  open,
  locale,
  activities,
  loading = false,
  districtLabel,
  onSelectActivity,
  onClose,
}: ActivitiesDirectoryModalProps) {
  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();
  const cardWidth = Math.max(136, Math.floor((screenWidth - 40 - 12) / 2));
  const [searchQuery, setSearchQuery] = useState('');
  const [group, setGroup] = useState<ActivityGroup>('all');

  useEffect(() => {
    if (!open) {
      setSearchQuery('');
      setGroup('all');
    }
  }, [open]);

  const eligibleActivities = useMemo(() => {
    return [...activities]
      .filter((a) => (typeof a.verifiedFarmCount === 'number' ? a.verifiedFarmCount > 0 : true))
      .sort((a, b) => {
        const diff = (b.verifiedFarmCount ?? 0) - (a.verifiedFarmCount ?? 0);
        if (diff !== 0) return diff;
        return a.sortOrder - b.sortOrder;
      });
  }, [activities]);

  const popularActivities = useMemo(
    () => eligibleActivities.slice(0, 4),
    [eligibleActivities],
  );

  const filteredActivities = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return eligibleActivities.filter((a) => {
      if (group !== 'all' && getActivityGroup(`${a.code} ${a.labelEn}`) !== group) {
        return false;
      }
      if (!q) return true;
      return (
        a.labelEn.toLowerCase().includes(q) ||
        a.labelTa.toLowerCase().includes(q) ||
        a.code.toLowerCase().includes(q)
      );
    });
  }, [eligibleActivities, group, searchQuery]);

  const isFiltered = Boolean(searchQuery.trim() || group !== 'all');

  return (
    <Modal
      visible={open}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <View style={[styles.screen, { paddingTop: Math.max(insets.top, 12) }]}>
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.headerTextWrap}>
            <Text style={styles.headerTitle}>
              {locale === 'ta' ? 'பண்ணை செயல்பாடுகள்' : 'Explore farm activities'}
            </Text>
            <Text style={styles.headerSubtitle} numberOfLines={1}>
              {districtLabel
                ? locale === 'ta'
                  ? `${districtLabel} · ${eligibleActivities.length} செயல்பாடுகள்`
                  : `${districtLabel} · ${eligibleActivities.length} available experiences`
                : locale === 'ta'
                  ? 'சரிபார்க்கப்பட்ட பண்ணைகளின் உண்மையான அனுபவங்கள்'
                  : 'Discover authentic experiences across verified farms.'}
            </Text>
          </View>
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close activities directory"
            style={styles.closeBtn}
          >
            <AppIcon name="x" size={18} color={TEXT_PRIMARY} strokeWidth={2.4} />
          </Pressable>
        </View>

        {/* Search Input */}
        <View style={styles.searchWrap}>
          <View style={styles.searchBox}>
            <AppIcon name="search" size={17} color={FOREST_GREEN} strokeWidth={2.2} />
            <TextInput
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder={
                locale === 'ta'
                  ? 'செயல்பாடுகளைத் தேடுக...'
                  : 'Search activities (cart ride, pottery, cooking...)'
              }
              placeholderTextColor={TEXT_SECONDARY}
              autoCapitalize="none"
              autoCorrect={false}
              style={styles.searchInput}
              accessibilityLabel="Search farm activities"
            />
            {searchQuery.length > 0 ? (
              <Pressable
                onPress={() => setSearchQuery('')}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Clear activity search"
              >
                <AppIcon name="x" size={15} color={TEXT_SECONDARY} strokeWidth={2.3} />
              </Pressable>
            ) : null}
          </View>
        </View>

        {/* Category Chips */}
        <View style={styles.chipsBar}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chipsRow}
          >
            {ACTIVITY_GROUP_CHIPS.map((chip) => {
              const active = group === chip.id;
              return (
                <Pressable
                  key={chip.id}
                  onPress={() => setGroup(chip.id)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  style={[styles.chip, active ? styles.chipActive : styles.chipInactive]}
                >
                  <Text style={[styles.chipText, active ? styles.chipTextActive : undefined]}>
                    {locale === 'ta' ? chip.labelTa : chip.labelEn}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>

        <ScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: Math.max(insets.bottom, 20) + 18 },
          ]}
        >
          {loading ? (
            <LoadingView message="Loading farm activities..." />
          ) : (
            <>
              {/* Popular Horizontal Highlight when unfiltered */}
              {!isFiltered && popularActivities.length > 0 ? (
                <View style={styles.sectionBlock}>
                  <Text style={styles.sectionLabel}>
                    {locale === 'ta' ? 'பிரபலமானவை' : 'Popular activities'}
                  </Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.popularRow}
                  >
                    {popularActivities.map((act) => (
                      <ActivityCard
                        key={`pop-${act.id}`}
                        activity={act}
                        locale={locale}
                        onPress={(picked) => {
                          onClose();
                          onSelectActivity(picked);
                        }}
                        style={styles.popularCardWrap}
                      />
                    ))}
                  </ScrollView>
                </View>
              ) : null}

              {/* Complete 2-Column Activity Grid */}
              <View style={styles.sectionBlock}>
                <Text style={styles.sectionLabel}>
                  {isFiltered
                    ? locale === 'ta'
                      ? `பொருந்தும் செயல்பாடுகள் (${filteredActivities.length})`
                      : `Matching activities (${filteredActivities.length})`
                    : locale === 'ta'
                      ? `அனைத்து செயல்பாடுகள் (${filteredActivities.length})`
                      : `All activities (${filteredActivities.length})`}
                </Text>

                {filteredActivities.length === 0 ? (
                  <EmptyState
                    title={locale === 'ta' ? 'செயல்பாடுகள் இல்லை' : 'No matching activities'}
                    description={
                      locale === 'ta'
                        ? 'வேறு வார்த்தை அல்லது வகையை முயற்சிக்கவும்.'
                        : 'Try another search term or reset your filters.'
                    }
                    actionLabel={locale === 'ta' ? 'அனைத்தையும் காண்க' : 'Reset Filters'}
                    onAction={() => {
                      setSearchQuery('');
                      setGroup('all');
                    }}
                  />
                ) : (
                  <View style={styles.grid}>
                    {filteredActivities.map((act) => (
                      <ActivityCard
                        key={act.id}
                        activity={act}
                        locale={locale}
                        onPress={(picked) => {
                          onClose();
                          onSelectActivity(picked);
                        }}
                        style={{ width: cardWidth }}
                      />
                    ))}
                  </View>
                )}
              </View>
            </>
          )}
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: WARM_IVORY,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 12,
    gap: 12,
  },
  headerTextWrap: {
    flex: 1,
    gap: 2,
  },
  headerTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: TEXT_PRIMARY,
    letterSpacing: -0.35,
  },
  headerSubtitle: {
    fontSize: 13.5,
    color: TEXT_SECONDARY,
  },
  closeBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: SURFACE_WHITE,
    borderWidth: 1,
    borderColor: HAIRLINE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchWrap: {
    paddingHorizontal: 20,
    paddingBottom: 12,
  },
  searchBox: {
    height: 46,
    borderRadius: 23,
    backgroundColor: SURFACE_WHITE,
    borderWidth: 1,
    borderColor: HAIRLINE,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 15,
    gap: 9,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: TEXT_PRIMARY,
    paddingVertical: 0,
  },
  chipsBar: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: HAIRLINE,
    paddingBottom: 12,
  },
  chipsRow: {
    paddingHorizontal: 20,
    gap: 8,
  },
  chip: {
    height: 36,
    borderRadius: 18,
    paddingHorizontal: 14,
    justifyContent: 'center',
    borderWidth: 1,
  },
  chipActive: {
    backgroundColor: FOREST_GREEN,
    borderColor: FOREST_GREEN,
  },
  chipInactive: {
    backgroundColor: SURFACE_WHITE,
    borderColor: HAIRLINE,
  },
  chipText: {
    fontSize: 13,
    fontWeight: '600',
    color: TEXT_PRIMARY,
  },
  chipTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  scrollContent: {
    paddingTop: 18,
    gap: 22,
  },
  sectionBlock: {
    gap: 12,
  },
  sectionLabel: {
    paddingHorizontal: 20,
    fontSize: 16,
    fontWeight: '700',
    color: TEXT_PRIMARY,
    letterSpacing: -0.2,
  },
  popularRow: {
    paddingHorizontal: 20,
    gap: 12,
  },
  popularCardWrap: {
    width: 228,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 20,
    gap: 12,
  },
  gridItem: {
    width: '48%',
    flexGrow: 1,
  },
});
