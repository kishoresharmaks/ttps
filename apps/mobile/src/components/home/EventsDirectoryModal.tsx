import {
  FARM_EVENT_CATEGORY_LABELS,
  FarmEventCategory,
  FarmEventDto,
  SupportedLocale,
  pickBilingualText,
} from '@ttps/shared';
import { useEffect, useMemo, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  MobileDistrictItem,
  fetchMobilePublicEvents,
  resolveMobileMediaUrl,
} from '../../mobile-api';
import { FarmImage } from '../FarmImage';
import { AppIcon, EmptyState, LoadingView } from '../ui';
import { DistrictPickerSheet } from './DistrictPickerSheet';

export type EventsDirectoryFilter = 'ALL' | 'EVENTS' | FarmEventCategory;

const FOREST_GREEN = '#244B35';
const FOREST_SOFT = '#EBF2ED';
const CANVAS_WHITE = '#FFFFFF';
const TEXT_PRIMARY = '#18241C';
const TEXT_SECONDARY = '#647068';
const HAIRLINE = '#ECEAE4';

const FILTER_CHIPS: Array<{ id: EventsDirectoryFilter; labelEn: string; labelTa: string }> = [
  { id: 'ALL', labelEn: 'All', labelTa: 'அனைத்தும்' },
  { id: 'EVENTS', labelEn: 'Farm Events', labelTa: 'பண்ணை நிகழ்வுகள்' },
  { id: 'WORKSHOP', labelEn: 'Workshops', labelTa: 'பயிற்சிகள்' },
  { id: 'FESTIVAL', labelEn: 'Festivals', labelTa: 'திருவிழாக்கள்' },
  { id: 'FOOD_FEAST', labelEn: 'Feasts', labelTa: 'விருந்துகள்' },
  { id: 'HERITAGE_GAME', labelEn: "90's Games", labelTa: '90ஸ் விளையாட்டு' },
];

export interface EventsDirectoryModalProps {
  open: boolean;
  locale: SupportedLocale;
  districts: MobileDistrictItem[];
  initialDistrictId?: string;
  initialFilter?: EventsDirectoryFilter;
  onSelectEvent: (ev: FarmEventDto) => void;
  onClose: () => void;
}

export function EventsDirectoryModal({
  open,
  locale,
  districts,
  initialDistrictId = '',
  initialFilter = 'ALL',
  onSelectEvent,
  onClose,
}: EventsDirectoryModalProps) {
  const insets = useSafeAreaInsets();
  const [filter, setFilter] = useState<EventsDirectoryFilter>(initialFilter);
  const [districtId, setDistrictId] = useState<string>(initialDistrictId);
  const [districtSheetOpen, setDistrictSheetOpen] = useState(false);
  const [events, setEvents] = useState<FarmEventDto[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    setFilter(initialFilter);
    setDistrictId(initialDistrictId);
  }, [open, initialFilter, initialDistrictId]);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    void fetchMobilePublicEvents({
      limit: 50,
      ...(districtId ? { districtId } : {}),
    })
      .then((rows) => {
        if (active) setEvents(rows);
      })
      .catch(() => {
        if (active) setEvents([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, districtId]);

  const filteredEvents = useMemo(() => {
    if (filter === 'ALL') return events;
    if (filter === 'EVENTS') return events.filter((e) => e.category !== 'WORKSHOP');
    return events.filter((e) => e.category === filter);
  }, [events, filter]);

  const activeDistrict = districts.find((d) => d.id === districtId) ?? null;
  const activeDistrictName = activeDistrict
    ? pickBilingualText({ en: activeDistrict.nameEn, ta: activeDistrict.nameTa }, locale)
    : null;

  return (
    <Modal
      visible={open}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <View style={[styles.screen, { paddingTop: Math.max(insets.top, 12) }]}>
        <View style={styles.header}>
          <View style={styles.headerTextWrap}>
            <Text style={styles.headerTitle}>
              {filter === 'WORKSHOP'
                ? locale === 'ta'
                  ? 'விவசாயப் பயிற்சிகள்'
                  : 'Farming Workshops'
                : locale === 'ta'
                  ? 'பண்ணை நிகழ்வுகள் & பயிற்சிகள்'
                  : 'Events & Workshops'}
            </Text>
            <Text style={styles.headerSub}>
              {filteredEvents.length}{' '}
              {locale === 'ta'
                ? 'நேரடி நிகழ்வுகள்'
                : filteredEvents.length === 1
                  ? 'upcoming listing'
                  : 'upcoming listings'}
            </Text>
          </View>

          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close events directory"
            style={styles.closeBtn}
          >
            <AppIcon name="x" size={18} color={TEXT_PRIMARY} strokeWidth={2.4} />
          </Pressable>
        </View>

        <View style={styles.filterBar}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chipsRow}
          >
            <Pressable
              onPress={() => setDistrictSheetOpen(true)}
              accessibilityRole="button"
              accessibilityLabel="Filter events by district"
              style={[styles.chip, districtId ? styles.chipActive : styles.chipInactive]}
            >
              <AppIcon
                name="map-pin"
                size={13}
                color={districtId ? '#FFFFFF' : FOREST_GREEN}
                strokeWidth={2.3}
              />
              <Text style={[styles.chipText, districtId ? styles.chipTextActive : undefined]}>
                {activeDistrictName ?? (locale === 'ta' ? 'மாவட்டம்' : 'All districts')}
              </Text>
            </Pressable>

            {FILTER_CHIPS.map((item) => {
              const active = filter === item.id;
              return (
                <Pressable
                  key={item.id}
                  onPress={() => setFilter(item.id)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  style={[styles.chip, active ? styles.chipActive : styles.chipInactive]}
                >
                  <Text style={[styles.chipText, active ? styles.chipTextActive : undefined]}>
                    {locale === 'ta' ? item.labelTa : item.labelEn}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>

        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: Math.max(insets.bottom, 20) + 16 },
          ]}
        >
          {loading ? (
            <LoadingView message="Loading live events..." />
          ) : filteredEvents.length === 0 ? (
            <EmptyState
              title="No matching events"
              description="Try another category or reset the district filter."
              actionLabel="Show All Events"
              onAction={() => {
                setFilter('ALL');
                setDistrictId('');
              }}
            />
          ) : (
            filteredEvents.map((ev) => {
              const title = pickBilingualText({ en: ev.titleEn, ta: ev.titleTa }, locale);
              const farmLabel = pickBilingualText({ en: ev.farmName, ta: ev.farmNameTa }, locale);
              const distLabel = pickBilingualText(
                { en: ev.districtNameEn, ta: ev.districtNameTa },
                locale,
              );
              const catLabel = pickBilingualText(
                FARM_EVENT_CATEGORY_LABELS[ev.category],
                locale,
              );
              const imgUrl = ev.imageUrl ? resolveMobileMediaUrl(ev.imageUrl) : null;
              const feeText =
                ev.entryFeePaise === null
                  ? locale === 'ta'
                    ? 'உறுதிப்படுத்தவும்'
                    : 'Confirm with host'
                  : ev.entryFeePaise === 0
                    ? locale === 'ta'
                      ? 'இலவசம்'
                      : 'Free entry'
                    : `₹${Math.round(ev.entryFeePaise / 100)} / guest`;

              return (
                <Pressable
                  key={ev.id}
                  onPress={() => onSelectEvent(ev)}
                  accessibilityRole="button"
                  accessibilityLabel={title}
                  style={styles.card}
                >
                  <View style={styles.imageWrap}>
                    <FarmImage
                      url={imgUrl}
                      fallbackTitle={title}
                      height={180}
                      borderRadius={18}
                      style={styles.fill}
                    />
                    <View style={styles.datePill}>
                      <Text style={styles.datePillText}>{ev.eventDate}</Text>
                    </View>
                  </View>
                  <View style={styles.meta}>
                    <Text style={styles.catLabel}>
                      {catLabel}
                      {ev.startTime ? ` · ${ev.startTime}` : ''}
                    </Text>
                    <Text style={styles.title} numberOfLines={1}>
                      {title}
                    </Text>
                    <Text style={styles.sub} numberOfLines={1}>
                      {farmLabel} · {distLabel}
                    </Text>
                    <Text style={styles.fee}>{feeText}</Text>
                  </View>
                </Pressable>
              );
            })
          )}
        </ScrollView>

        <DistrictPickerSheet
          open={districtSheetOpen}
          districts={districts}
          selectedDistrictId={districtId}
          locale={locale}
          onSelect={(id) => {
            setDistrictId(id);
            setDistrictSheetOpen(false);
          }}
          onClose={() => setDistrictSheetOpen(false)}
        />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: CANVAS_WHITE,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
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
    letterSpacing: -0.4,
  },
  headerSub: {
    fontSize: 12.5,
    color: TEXT_SECONDARY,
  },
  closeBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#F3F2EE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterBar: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: HAIRLINE,
    paddingBottom: 12,
  },
  chipsRow: {
    paddingHorizontal: 16,
    gap: 8,
  },
  chip: {
    height: 36,
    borderRadius: 18,
    paddingHorizontal: 13,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
  },
  chipActive: {
    backgroundColor: FOREST_GREEN,
    borderColor: FOREST_GREEN,
  },
  chipInactive: {
    backgroundColor: CANVAS_WHITE,
    borderColor: '#E4E0D8',
  },
  chipText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: TEXT_PRIMARY,
  },
  chipTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  listContent: {
    padding: 16,
    gap: 18,
  },
  card: {
    gap: 10,
  },
  imageWrap: {
    height: 180,
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: '#F4F3EF',
  },
  fill: {
    width: '100%',
    height: '100%',
  },
  datePill: {
    position: 'absolute',
    top: 10,
    left: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.95)',
    paddingHorizontal: 9,
    paddingVertical: 4,
    ...Platform.select({
      ios: {
        shadowColor: '#000000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.12,
        shadowRadius: 4,
      },
      android: {
        elevation: 2,
      },
    }),
  },
  datePillText: {
    fontSize: 11,
    fontWeight: '700',
    color: TEXT_PRIMARY,
  },
  meta: {
    gap: 2,
    paddingHorizontal: 2,
  },
  catLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: FOREST_GREEN,
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
    color: TEXT_PRIMARY,
    letterSpacing: -0.2,
  },
  sub: {
    fontSize: 13,
    color: TEXT_SECONDARY,
  },
  fee: {
    fontSize: 13,
    fontWeight: '600',
    color: FOREST_GREEN,
    marginTop: 1,
  },
});
