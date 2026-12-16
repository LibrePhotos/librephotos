import type { ReactNode } from "react";
import { Linking, Pressable, Text, View, type TextStyle } from "react-native";
import { Image } from "expo-image";
import { useTranslation } from "react-i18next";
import { Media, squareThumbnailUrl, bigThumbnailUrl, type PigPhoto, type Rewind } from "@librephotos/api-client";
import { Icon } from "@/components/Icon";
import { faceImageUrl } from "@/features/faces/faceImage";
import { intlLocale } from "@/lib/format";
import { usd } from "./cloudPrices";
import { busiestMonth, pace, quietestMonth, type RewindSlideKey } from "./slidePlan";

export const GITHUB_REPO_LINK = "https://github.com/LibrePhotos/librephotos";

export const SLIDE_COLORS: Record<RewindSlideKey, { background: string; text: string }> = {
  intro: { background: "#0b4f8a", text: "#ffffff" },
  count: { background: "#ffd43b", text: "#212529" },
  people: { background: "#a61e4d", text: "#ffffff" },
  places: { background: "#2b8a3e", text: "#ffffff" },
  months: { background: "#1f1f1f", text: "#ffffff" },
  end: { background: "#ffffff", text: "#212529" },
};

const PACE_KEYS = { day: "rewind.perDay", week: "rewind.perWeek", month: "rewind.perMonth" } as const;

type MediaSource = Readonly<{ base: string; headers: Record<string, string> }>;
type SlideProps = Readonly<{ rewind: Rewind; media: MediaSource; color: string; saving: number }>;

function Line({ children, color, style }: { children: ReactNode; color: string; style?: TextStyle }) {
  return <Text style={[{ color, fontSize: 16, lineHeight: 22 }, style]}>{children}</Text>;
}

function Slide({ children, testID }: { children: ReactNode; testID: string }) {
  return (
    <View testID={testID} style={{ flex: 1, paddingHorizontal: 24, paddingTop: 96, paddingBottom: 48, gap: 12 }}>
      {children}
    </View>
  );
}

function Thumbnails({
  photos,
  media,
  columns,
  inline = false,
}: {
  photos: readonly PigPhoto[];
  media: MediaSource;
  columns: number;
  inline?: boolean;
}) {
  if (photos.length === 0) return null;
  const share = `${100 / columns}%` as const;
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", marginTop: inline ? 0 : "auto", borderRadius: 12, overflow: "hidden" }}>
      {photos.map((photo) => (
        <View key={photo.id} style={{ width: share, aspectRatio: 1, padding: 1 }}>
          <Image
            source={{
              uri:
                photo.type === Media.VIDEO
                  ? bigThumbnailUrl(media.base, photo.image_hash)
                  : squareThumbnailUrl(media.base, photo.image_hash),
              headers: media.headers,
            }}
            style={{ width: "100%", height: "100%" }}
            contentFit="cover"
            cachePolicy="disk"
          />
        </View>
      ))}
    </View>
  );
}

export function coverCollage<T>(photos: readonly T[]): { photos: readonly T[]; columns: number } {
  if (photos.length >= 6) return { photos: photos.slice(0, 6), columns: 3 };
  if (photos.length >= 4) return { photos: photos.slice(0, 4), columns: 2 };
  return { photos, columns: Math.max(photos.length, 1) };
}

function IntroSlide({ rewind, media, color }: SlideProps) {
  const { t, i18n } = useTranslation();
  const collage = coverCollage(rewind.cover_photos);
  const total = rewind.photo_count + rewind.video_count;
  return (
    <View testID="rewind-slide-intro" style={{ flex: 1, paddingHorizontal: 24, justifyContent: "center", gap: 12 }}>
      <Thumbnails photos={collage.photos} media={media} columns={collage.columns} inline />
      <View style={{ gap: 4, marginTop: 16 }}>
        <Line color={color} style={{ fontSize: 13, fontWeight: "700", letterSpacing: 1.5 }}>
          LIBREPHOTOS
        </Line>
        <Line color={color} style={{ fontSize: 40, lineHeight: 46, fontWeight: "800" }}>
          {t("rewind.title", { year: rewind.year })}
        </Line>
        <Line color={color} style={{ fontSize: 18, fontWeight: "600" }}>
          {`${new Intl.NumberFormat(intlLocale(i18n.language)).format(total)} ${t("rewind.photosAndVideos", { count: total })}`}
        </Line>
      </View>
    </View>
  );
}

function CountSlide({ rewind, media, color }: SlideProps) {
  const { t, i18n } = useTranslation();
  const locale = intlLocale(i18n.language);
  const total = rewind.photo_count + rewind.video_count;
  const day = rewind.busiest_day;
  const often = pace(total, rewind.year);
  const dayMatch = day ? /^(\d{4})-(\d{2})-(\d{2})/.exec(day.date) : null;
  const dayName = dayMatch
    ? new Date(Number(dayMatch[1]), Number(dayMatch[2]) - 1, Number(dayMatch[3])).toLocaleDateString(locale, {
        day: "numeric",
        month: "long",
      })
    : "";
  return (
    <Slide testID="rewind-slide-count">
      <Line color={color} style={{ fontSize: 20, fontWeight: "700" }}>
        {t("rewind.captured")}
      </Line>
      <Line color={color} style={{ fontSize: 72, lineHeight: 80, fontWeight: "900" }}>
        {new Intl.NumberFormat(locale).format(total)}
      </Line>
      <Line color={color} style={{ fontSize: 20, fontWeight: "700" }}>
        {t("rewind.photosAndVideos", { count: total })}
      </Line>
      <Line color={color}>
        {often ? `${t(PACE_KEYS[often.per], { count: often.count })} ` : null}
        {day ? t("rewind.busiestDay", { date: dayName, count: day.count }) : null}
      </Line>
      <Thumbnails photos={rewind.busiest_day_photos} media={media} columns={4} />
    </Slide>
  );
}

function Face({ url, name, size, media }: { url: string | null; name: string; size: number; media: MediaSource }) {
  const source = faceImageUrl(media.base, { face_url: url, image: null });
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        overflow: "hidden",
        backgroundColor: "rgba(255,255,255,0.25)",
        borderWidth: size > 80 ? 4 : 0,
        borderColor: "#ffffff",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {source ? (
        <Image source={{ uri: source, headers: media.headers }} style={{ width: size, height: size }} contentFit="cover" />
      ) : (
        <Text style={{ color: "#ffffff", fontSize: size / 2.5, fontWeight: "700" }}>{name.slice(0, 1)}</Text>
      )}
    </View>
  );
}

function PeopleSlide({ rewind, media, color }: SlideProps) {
  const { t } = useTranslation();
  const [top, ...others] = rewind.people;
  if (!top) return null;
  return (
    <Slide testID="rewind-slide-people">
      <Line color={color} style={{ fontSize: 20, fontWeight: "700", textAlign: "center" }}>
        {t("rewind.mostPhotographed")}
      </Line>
      <View style={{ alignItems: "center", gap: 8, marginTop: 12 }}>
        <Face url={top.face_url} name={top.name} size={148} media={media} />
        <Line color={color} style={{ fontSize: 32, lineHeight: 38, fontWeight: "800" }}>
          {top.name}
        </Line>
        <Line color={color}>{t("rewind.inPhotos", { count: top.photo_count })}</Line>
      </View>
      {others.length > 0 ? (
        <View style={{ marginTop: "auto", alignItems: "center", gap: 8 }}>
          <Line color={color} style={{ fontSize: 14 }}>
            {t("rewind.followedBy")}
          </Line>
          <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 16 }}>
            {others.map((person) => (
              <View key={person.id} style={{ alignItems: "center", gap: 4 }}>
                <Face url={person.face_url} name={person.name} size={48} media={media} />
                <Line color={color} style={{ fontSize: 12 }}>
                  {person.name}
                </Line>
              </View>
            ))}
          </View>
        </View>
      ) : null}
    </Slide>
  );
}

function PlacesSlide({ rewind, color }: SlideProps) {
  const { t, i18n } = useTranslation();
  return (
    <Slide testID="rewind-slide-places">
      <Line color={color} style={{ fontSize: 20, fontWeight: "700" }}>
        {t("rewind.wentPlaces")}
      </Line>
      <Line color={color} style={{ fontSize: 72, lineHeight: 80, fontWeight: "900" }}>
        {new Intl.NumberFormat(intlLocale(i18n.language)).format(rewind.place_count)}
      </Line>
      <Line color={color} style={{ fontSize: 20, fontWeight: "700" }}>
        {t("rewind.places", { count: rewind.place_count })}
        {rewind.country_count > 1 ? ` ${t("rewind.countries", { count: rewind.country_count })}` : null}
      </Line>
      <View style={{ marginTop: "auto", gap: 8 }}>
        <Line color={color} style={{ fontSize: 14 }}>
          {t("rewind.topPlaces")}
        </Line>
        {rewind.top_places.map((place, index) => (
          <View
            key={place.name}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 12,
              backgroundColor: "rgba(255,255,255,0.14)",
              borderRadius: 10,
              paddingHorizontal: 12,
              paddingVertical: 10,
            }}
          >
            <Line color={color} style={{ fontWeight: "800", width: 18 }}>
              {String(index + 1)}
            </Line>
            <Text numberOfLines={1} style={{ color, fontWeight: "600", flex: 1 }}>
              {place.name}
            </Text>
            <Text style={{ color, fontSize: 13 }}>{t("rewind.inPhotos", { count: place.photo_count })}</Text>
          </View>
        ))}
      </View>
    </Slide>
  );
}

function MonthsSlide({ rewind, color }: SlideProps) {
  const { t, i18n } = useTranslation();
  const locale = intlLocale(i18n.language);
  const best = busiestMonth(rewind.months);
  const quiet = quietestMonth(rewind.months);
  const most = Math.max(...rewind.months, 1);
  const monthName = (month: number, style: "long" | "narrow") =>
    new Date(rewind.year, month, 1).toLocaleDateString(locale, { month: style });
  return (
    <Slide testID="rewind-slide-months">
      <Line color={color} style={{ fontSize: 20, fontWeight: "700" }}>
        {t("rewind.busiestMonth")}
      </Line>
      <Line color="#ffd43b" style={{ fontSize: 40, lineHeight: 46, fontWeight: "800" }}>
        {monthName(best, "long")}
      </Line>
      <Line color={color}>
        {t("rewind.monthCount", { count: rewind.months[best] ?? 0 })}{" "}
        {quiet === best ? null : t("rewind.quietestMonth", { month: monthName(quiet, "long") })}
      </Line>
      <View style={{ marginTop: "auto", gap: 6 }}>
        <View style={{ height: 160, flexDirection: "row", alignItems: "flex-end", gap: 4 }}>
          {rewind.months.map((count, month) => (
            <View
              key={month}
              style={{
                flex: 1,
                height: `${Math.max(2, Math.round((count / most) * 100))}%`,
                borderRadius: 3,
                backgroundColor: month === best ? "#ffd43b" : "#696969",
              }}
            />
          ))}
        </View>
        <View style={{ flexDirection: "row", gap: 4 }}>
          {rewind.months.map((_, month) => (
            <Text key={month} style={{ flex: 1, textAlign: "center", color: "#ced4da", fontSize: 11 }}>
              {monthName(month, "narrow")}
            </Text>
          ))}
        </View>
      </View>
    </Slide>
  );
}

function EndSlide({ color, saving }: SlideProps) {
  const { t, i18n } = useTranslation();
  return (
    <Slide testID="rewind-slide-end">
      <Line color={color} style={{ fontSize: 30, lineHeight: 36, fontWeight: "800" }}>
        {t("rewind.stayedHome")}
      </Line>
      <Line color={color}>{t("rewind.private")}</Line>
      {saving > 0 ? (
        <View testID="rewind-saving" style={{ backgroundColor: "#ebfbee", borderRadius: 12, padding: 14, gap: 2 }}>
          <Text style={{ color: "#2b8a3e", fontSize: 26, fontWeight: "800" }}>{usd(saving, intlLocale(i18n.language))}</Text>
          <Text style={{ color: "#2b8a3e", fontSize: 12 }}>{t("rewind.saved")}</Text>
        </View>
      ) : null}
      <View style={{ marginTop: "auto", gap: 12 }}>
        <Line color={color}>{t("rewind.askStar")}</Line>
        <Pressable
          testID="rewind-star"
          accessibilityRole="link"
          onPress={() => void Linking.openURL(GITHUB_REPO_LINK)}
          style={{
            backgroundColor: "#212529",
            borderRadius: 10,
            paddingVertical: 12,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            gap: 8,
          }}
        >
          <Icon name="star" size={16} color="#ffffff" />
          <Text style={{ color: "#ffffff", fontWeight: "700" }}>{t("rewind.star")}</Text>
        </Pressable>
      </View>
    </Slide>
  );
}

export function RewindSlide({
  slide,
  rewind,
  media,
  saving,
}: {
  slide: RewindSlideKey;
  rewind: Rewind;
  media: MediaSource;
  saving: number;
}) {
  const props = { rewind, media, saving, color: SLIDE_COLORS[slide].text };
  switch (slide) {
    case "intro":
      return <IntroSlide {...props} />;
    case "count":
      return <CountSlide {...props} />;
    case "people":
      return <PeopleSlide {...props} />;
    case "places":
      return <PlacesSlide {...props} />;
    case "months":
      return <MonthsSlide {...props} />;
    case "end":
      return <EndSlide {...props} />;
  }
}
