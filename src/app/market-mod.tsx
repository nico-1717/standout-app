import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { useApp } from '@/core/app/AppProvider';
import { useTheme } from '@/core/theme/ThemeProvider';
import { habitsTheme } from '@/features/habits/habitsTheme';
import { Sheet } from '@/features/habits/Sheet';
import type { Report } from '@/features/market/api';
import {
  errorKey,
  MK_ICONS,
  MkButton,
  MkHeader,
  MkRound,
  useToast,
  useWhen,
} from '@/features/market/MarketUi';
import { WritingScroll } from '@/ui/keyboard';

/**
 * La moderazione del Mercato (public/market/mod.php): le segnalazioni, il ritiro di un annuncio con il motivo,
 * il blocco di un autore. Solo per i moderatori (il server risponde 403 a tutti gli altri).
 */
type Status = 'open' | 'done' | 'dismissed';
type Data = {
  reports: Report[];
  blocked: { user_id: number; reason: string; blocked_at: string; username: string | null }[];
};

export default function MarketModScreen() {
  const th = useTheme();
  const { t } = useTranslation();
  const when = useWhen();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { market } = useApp();
  const [toast, showToast] = useToast();
  const [status, setStatus] = useState<Status>('open');
  const [data, setData] = useState<{ for: Status; d: Data } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [ask, setAsk] = useState<{ kind: 'remove' | 'block'; code?: string; user?: number } | null>(
    null,
  );
  const [reason, setReason] = useState('');

  const load = useCallback(
    (s: Status) =>
      market
        .moderation(s)
        .then((d) => setData({ for: s, d }))
        .catch((e) => setFailed(t(errorKey(e)))),
    [market, t],
  );
  useEffect(() => {
    void load(status);
  }, [status, load]);

  const act = async (p: Promise<unknown>) => {
    try {
      await p;
      showToast(t('market.fatto'));
      void load(status);
    } catch (e) {
      showToast(t(errorKey(e)));
    }
  };

  const d = data && data.for === status ? data.d : null;
  const ht = habitsTheme(th.scheme, th.brand, th.style);

  return (
    <View testID="market-mod" style={{ flex: 1, backgroundColor: th.bg }}>
      <MkHeader
        title={t('market.moderazione')}
        sub={t('market.moderazione_sub')}
        left={
          <MkRound
            testID="mkm-back"
            label={t('market.indietro')}
            icon={MK_ICONS.back}
            onPress={() => router.back()}
          />
        }
      />
      <WritingScroll
        contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: insets.bottom + 60 }}
      >
        <View
          style={{
            flexDirection: 'row',
            gap: 4,
            padding: 3,
            borderRadius: 12,
            backgroundColor: th.surface2,
          }}
        >
          {(
            [
              ['open', 'market.mod_aperte'],
              ['done', 'market.mod_chiuse'],
              ['dismissed', 'market.mod_scartate'],
            ] as const
          ).map(([k, label]) => (
            <Pressable
              key={k}
              testID={`mkm-tab-${k}`}
              onPress={() => setStatus(k)}
              style={{
                flex: 1,
                height: 36,
                borderRadius: 9,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: status === k ? th.surface : 'transparent',
              }}
            >
              <Text style={{ color: th.text, fontSize: 14, fontWeight: '700' }}>{t(label)}</Text>
            </Pressable>
          ))}
        </View>
        {!d ? (
          <Text style={{ color: th.text3, textAlign: 'center', marginTop: 30 }}>
            {failed ?? '…'}
          </Text>
        ) : !d.reports.length ? (
          <Text style={{ color: th.text2, textAlign: 'center', marginTop: 30 }}>
            {t('market.mod_vuoto')}
          </Text>
        ) : (
          d.reports.map((r) => (
            <View
              key={r.id}
              testID={`mkm-report-${r.id}`}
              style={{ padding: 14, borderRadius: 18, backgroundColor: th.surface, gap: 6 }}
            >
              <View
                style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}
              >
                <View
                  style={{
                    paddingHorizontal: 8,
                    paddingVertical: 2,
                    borderRadius: 99,
                    backgroundColor: th.redSoft,
                  }}
                >
                  <Text style={{ color: th.red, fontSize: 11, fontWeight: '800' }}>
                    {t(`market.motivo_${r.reason}`)}
                  </Text>
                </View>
                <Pressable
                  onPress={() =>
                    router.push({ pathname: '/market-listing', params: { code: r.code } })
                  }
                  style={{ flex: 1 }}
                >
                  <Text
                    numberOfLines={1}
                    style={{ color: th.text, fontSize: 15.5, fontWeight: '800' }}
                  >
                    {r.title}
                  </Text>
                </Pressable>
              </View>
              <Text style={{ color: th.text2, fontSize: 12.5, fontWeight: '600' }}>
                {t('market.mod_autore', { nome: r.author_username ?? '?', n: r.reports_total })} ·{' '}
                {when(r.created_at)} · {t(`market.stato_${r.listing_status}`)}
              </Text>
              {r.body ? (
                <Text style={{ color: th.text, fontSize: 14, lineHeight: 19 }}>{r.body}</Text>
              ) : null}
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
                {r.status === 'open' ? (
                  <>
                    <MkButton
                      testID={`mkm-dismiss-${r.id}`}
                      small
                      tone="plain"
                      label={t('market.mod_scarta')}
                      onPress={() => void act(market.modReport(r.id, 'dismissed'))}
                    />
                    <MkButton
                      testID={`mkm-done-${r.id}`}
                      small
                      tone="plain"
                      label={t('market.mod_risolta')}
                      onPress={() => void act(market.modReport(r.id, 'done'))}
                    />
                  </>
                ) : (
                  <MkButton
                    testID={`mkm-reopen-${r.id}`}
                    small
                    tone="plain"
                    label={t('market.mod_riapri')}
                    onPress={() => void act(market.modReport(r.id, 'open'))}
                  />
                )}
                {r.listing_status !== 'removed' ? (
                  <MkButton
                    testID={`mkm-remove-${r.id}`}
                    small
                    tone="red"
                    label={t('market.mod_togli')}
                    onPress={() => setAsk({ kind: 'remove', code: r.code })}
                  />
                ) : null}
                <MkButton
                  testID={`mkm-block-${r.id}`}
                  small
                  tone="red"
                  label={t('market.mod_blocca')}
                  onPress={() => setAsk({ kind: 'block', user: r.author_id })}
                />
              </View>
            </View>
          ))
        )}
        {d && d.blocked.length ? (
          <View style={{ gap: 8, marginTop: 10 }}>
            <Text style={{ color: th.text, fontSize: 19, fontWeight: '800' }}>
              {t('market.mod_bloccati')}
            </Text>
            {d.blocked.map((b) => (
              <View
                key={b.user_id}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 10,
                  padding: 12,
                  borderRadius: 16,
                  backgroundColor: th.surface,
                }}
              >
                <View style={{ flex: 1 }}>
                  <Text style={{ color: th.text, fontSize: 15, fontWeight: '700' }}>
                    {b.username ?? `#${b.user_id}`}
                  </Text>
                  <Text style={{ color: th.text2, fontSize: 12.5 }}>
                    {b.reason} · {when(b.blocked_at)}
                  </Text>
                </View>
                <MkButton
                  testID={`mkm-unblock-${b.user_id}`}
                  small
                  tone="plain"
                  label={t('market.mod_sblocca')}
                  onPress={() => void act(market.modUser(b.user_id, false, ''))}
                />
              </View>
            ))}
          </View>
        ) : null}
      </WritingScroll>
      <Sheet
        visible={ask !== null}
        title={t(ask?.kind === 'block' ? 'market.mod_blocca' : 'market.mod_togli')}
        th={ht}
        onClose={() => setAsk(null)}
        testID="mkm-sheet"
      >
        <View style={{ padding: 20, paddingTop: 4, gap: 10 }}>
          <Text style={{ color: th.text2, fontSize: 14 }}>{t('market.mod_motivo')}</Text>
          <TextInput
            testID="mkm-reason"
            value={reason}
            onChangeText={setReason}
            maxLength={300}
            style={{
              padding: 12,
              borderRadius: 12,
              backgroundColor: th.surface2,
              color: th.text,
              fontSize: 15,
            }}
          />
          <MkButton
            testID="mkm-confirm"
            tone="red"
            label={t('market.fatto')}
            onPress={() => {
              const a = ask;
              setAsk(null);
              setReason('');
              if (!a) return;
              if (a.kind === 'remove' && a.code) void act(market.modListing(a.code, true, reason));
              if (a.kind === 'block' && a.user) void act(market.modUser(a.user, true, reason));
            }}
          />
        </View>
      </Sheet>
      {toast}
    </View>
  );
}
