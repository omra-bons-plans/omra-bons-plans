import { useState, useCallback, useRef, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useIsMobile } from '@/hooks/use-mobile';
import { useLocation, Link } from 'react-router-dom';
import { cn } from '@/lib/utils';
import Sparkles from 'lucide-react/dist/esm/icons/sparkles';
import X from 'lucide-react/dist/esm/icons/x';
import RotateCcw from 'lucide-react/dist/esm/icons/rotate-ccw';
import MapPin from 'lucide-react/dist/esm/icons/map-pin';
import Calendar from 'lucide-react/dist/esm/icons/calendar';
import Hotel from 'lucide-react/dist/esm/icons/hotel';
import ArrowRight from 'lucide-react/dist/esm/icons/arrow-right';

type Step = 'welcome' | 'budget' | 'period' | 'city' | 'results';

interface Answers {
  budgetMin: number | null;
  budgetMax: number | null;
  budgetLabel: string;
  periodFrom: string | null;
  periodTo: string | null;
  periodLabel: string;
  city: string | null;
}

interface Offer {
  id: string;
  agency_name: string;
  price_eur: number;
  date_start: string | null;
  date_end: string | null;
  month_departure: string | null;
  departure_city: string | null;
  hotel_makkah: string | null;
  hotel_medinah: string | null;
  duration_nights: number | null;
  offer_title: string;
  formula_type: string | null;
}

interface ChatMsg {
  role: 'assistant' | 'user';
  text: string;
}

const INITIAL_ANSWERS: Answers = {
  budgetMin: null,
  budgetMax: null,
  budgetLabel: '',
  periodFrom: null,
  periodTo: null,
  periodLabel: '',
  city: null,
};

const BUDGET_OPTIONS: { label: string; min: number | null; max: number | null }[] = [
  { label: 'Moins de 1 000 €', min: null, max: 1000 },
  { label: '1 000 – 1 500 €', min: 1000, max: 1500 },
  { label: '1 500 – 2 000 €', min: 1500, max: 2000 },
  { label: 'Plus de 2 000 €', min: 2000, max: null },
  { label: 'Peu importe', min: null, max: null },
];

const PERIOD_OPTIONS: { label: string; from: string | null; to: string | null }[] = [
  { label: 'Décembre 2026', from: '2026-12-01', to: '2027-01-01' },
  { label: 'Janvier 2027', from: '2027-01-01', to: '2027-02-01' },
  { label: 'Février 2027', from: '2027-02-01', to: '2027-03-01' },
  { label: 'Mars 2027', from: '2027-03-01', to: '2027-04-01' },
  { label: 'Ramadan 2027', from: '2027-02-17', to: '2027-03-19' },
  { label: 'Peu importe', from: null, to: null },
];

const CITY_OPTIONS = ['Paris', 'Lyon', 'Marseille', 'Bruxelles', 'Genève', 'Peu importe'];

const MONTH_FR = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];

function formatDate(iso: string | null): string {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return '';
  return `${d} ${MONTH_FR[m - 1]} ${y}`;
}

/**
 * Assistant comparateur Omra (sans LLM) — chat guidé à choix rapides qui
 * recommande des offres réelles depuis la table `omra_offers` (Supabase).
 */
export const AssistantOmra = () => {
  const isMobile = useIsMobile();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<Step>('welcome');
  const [answers, setAnswers] = useState<Answers>(INITIAL_ANSWERS);
  const [messages, setMessages] = useState<ChatMsg[]>([
    { role: 'assistant', text: "Salam 👋 Je suis votre assistant Omra. En 3 questions, je vous trouve les meilleures offres." },
  ]);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [loading, setLoading] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  // Masquer sur les pages admin/auth
  const hiddenRoutes = ['/admin', '/auth', '/profile', '/settings', '/publish'];
  const shouldHide = hiddenRoutes.some((route) => location.pathname.startsWith(route));

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, offers, open, step]);

  if (shouldHide) return null;

  const pushAssistant = useCallback((text: string) => {
    setMessages((prev) => [...prev, { role: 'assistant', text }]);
  }, []);

  const pushUser = useCallback((text: string) => {
    setMessages((prev) => [...prev, { role: 'user', text }]);
  }, []);

  const reset = useCallback(() => {
    setAnswers(INITIAL_ANSWERS);
    setOffers([]);
    setStep('welcome');
    setMessages([
      { role: 'assistant', text: "Salam 👋 Je suis votre assistant Omra. En 3 questions, je vous trouve les meilleures offres." },
    ]);
  }, []);

  const start = useCallback(() => {
    pushAssistant('Question 1/3 — Quel est votre budget par personne ?');
    setStep('budget');
  }, [pushAssistant]);

  const chooseBudget = useCallback(
    (opt: (typeof BUDGET_OPTIONS)[number]) => {
      pushUser(opt.label);
      setAnswers((a) => ({ ...a, budgetMin: opt.min, budgetMax: opt.max, budgetLabel: opt.label }));
      pushAssistant('Question 2/3 — Quand souhaitez-vous partir ?');
      setStep('period');
    },
    [pushAssistant, pushUser],
  );

  const choosePeriod = useCallback(
    (opt: (typeof PERIOD_OPTIONS)[number]) => {
      pushUser(opt.label);
      setAnswers((a) => ({ ...a, periodFrom: opt.from, periodTo: opt.to, periodLabel: opt.label }));
      pushAssistant('Question 3/3 — D\u2019où partez-vous ?');
      setStep('city');
    },
    [pushAssistant, pushUser],
  );

  const chooseCity = useCallback(
    async (city: string) => {
      const actualCity = city === 'Peu importe' ? null : city;
      pushUser(city);
      setAnswers((a) => ({ ...a, city: actualCity }));
      pushAssistant('Je cherche les meilleures offres correspondant à vos critères…');
      setStep('results');
      setLoading(true);

      try {
        const todayISO = new Date().toISOString().split('T')[0];
        let q = supabase
          .from('omra_offers')
          .select(
            'id, agency_name, price_eur, month_departure, date_start, date_end, departure_city, formula_type, duration_nights, hotel_makkah, hotel_medinah, offer_title',
          )
          .eq('status', 'active')
          .eq('is_complet', false)
          .gte('date_start', todayISO)
          .order('price_eur', { ascending: true })
          .limit(25);

        const a = answers;
        if (a.budgetMin !== null) q = q.gte('price_eur', a.budgetMin);
        if (a.budgetMax !== null) q = q.lte('price_eur', a.budgetMax);
        if (a.periodFrom) q = q.gte('date_start', a.periodFrom);
        if (a.periodTo) q = q.lt('date_start', a.periodTo);
        if (actualCity) q = q.ilike('departure_city', `%${actualCity}%`);

        const { data, error } = await q;
        if (error) throw error;
        const rows = ((data || []) as Offer[]).slice(0, 5);
        setOffers(rows);
        pushAssistant(
          rows.length
            ? `Voici ${rows.length} offre(s) correspondant à vos critères 👇`
            : "Aucune offre ne correspond exactement à ces critères. Essayez d'élargir le budget ou la période.",
        );
      } catch (e) {
        setOffers([]);
        pushAssistant('Une erreur est survenue lors de la recherche. Merci de réessayer.');
      } finally {
        setLoading(false);
      }
    },
    [answers, pushAssistant, pushUser],
  );

  return (
    <>
      {/* Bouton flottant */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Assistant Omra"
        className={cn(
          'fixed z-[95] flex items-center gap-2 rounded-full shadow-lg transition-all duration-300 hover:scale-105 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary',
          isMobile
            ? 'right-4 bottom-[9rem] w-14 h-14 justify-center bg-primary text-white'
            : 'right-6 bottom-24 px-4 py-3 bg-primary text-white hover:bg-primary/90',
        )}
      >
        <Sparkles className={cn('fill-current', isMobile ? 'w-6 h-6' : 'w-5 h-5')} />
        {!isMobile && <span className="font-semibold text-sm whitespace-nowrap">Assistant Omra</span>}
      </button>

      {/* Panneau de chat */}
      {open && (
        <div
          className={cn(
            'fixed z-[96] flex flex-col overflow-hidden rounded-2xl border bg-white shadow-2xl',
            isMobile
              ? 'inset-x-3 bottom-[13rem] max-h-[60vh]'
              : 'right-6 bottom-44 w-[380px] max-h-[70vh]',
          )}
        >
          {/* En-tête */}
          <div className="flex items-center justify-between bg-primary px-4 py-3 text-white">
            <div className="flex items-center gap-2">
              <Sparkles className="w-5 h-5" />
              <div>
                <p className="font-semibold text-sm leading-tight">Assistant Omra</p>
                <p className="text-[11px] opacity-80">Recommandation d'offres</p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button onClick={reset} aria-label="Recommencer" className="p-1.5 rounded-full hover:bg-white/20">
                <RotateCcw className="w-4 h-4" />
              </button>
              <button onClick={() => setOpen(false)} aria-label="Fermer" className="p-1.5 rounded-full hover:bg-white/20">
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Messages */}
          <div ref={scrollRef} className="flex-1 overflow-y-auto px-3 py-3 space-y-3 bg-gray-50">
            {messages.map((m, i) => (
              <div key={i} className={cn('flex', m.role === 'user' ? 'justify-end' : 'justify-start')}>
                <div
                  className={cn(
                    'max-w-[85%] rounded-2xl px-3 py-2 text-sm leading-snug',
                    m.role === 'user'
                      ? 'bg-primary text-white rounded-br-sm'
                      : 'bg-white border text-gray-800 rounded-bl-sm',
                  )}
                >
                  {m.text}
                </div>
              </div>
            ))}

            {/* Boutons de l'étape courante */}
            {step === 'welcome' && (
              <div className="flex flex-wrap gap-2">
                <button onClick={start} className="px-4 py-2 rounded-full bg-primary text-white text-sm font-medium hover:bg-primary/90">
                  Trouver mon Omra ✨
                </button>
              </div>
            )}

            {step === 'budget' && (
              <div className="flex flex-wrap gap-2">
                {BUDGET_OPTIONS.map((o) => (
                  <button
                    key={o.label}
                    onClick={() => chooseBudget(o)}
                    className="px-3 py-1.5 rounded-full border border-primary text-primary text-sm font-medium hover:bg-primary hover:text-white transition-colors"
                  >
                    {o.label}
                  </button>
                ))}
              </div>
            )}

            {step === 'period' && (
              <div className="flex flex-wrap gap-2">
                {PERIOD_OPTIONS.map((o) => (
                  <button
                    key={o.label}
                    onClick={() => choosePeriod(o)}
                    className="px-3 py-1.5 rounded-full border border-primary text-primary text-sm font-medium hover:bg-primary hover:text-white transition-colors"
                  >
                    {o.label}
                  </button>
                ))}
              </div>
            )}

            {step === 'city' && (
              <div className="flex flex-wrap gap-2">
                {CITY_OPTIONS.map((c) => (
                  <button
                    key={c}
                    onClick={() => chooseCity(c)}
                    className="px-3 py-1.5 rounded-full border border-primary text-primary text-sm font-medium hover:bg-primary hover:text-white transition-colors"
                  >
                    {c}
                  </button>
                ))}
              </div>
            )}

            {loading && (
              <div className="flex justify-start">
                <div className="bg-white border rounded-2xl rounded-bl-sm px-4 py-3">
                  <div className="flex gap-1">
                    <span className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" />
                    <span className="w-2 h-2 bg-gray-400 rounded-full animate-bounce [animation-delay:120ms]" />
                    <span className="w-2 h-2 bg-gray-400 rounded-full animate-bounce [animation-delay:240ms]" />
                  </div>
                </div>
              </div>
            )}

            {/* Résultats */}
            {step === 'results' && !loading && offers.length > 0 && (
              <div className="space-y-2">
                {offers.map((o) => (
                  <Link
                    key={o.id}
                    to={`/offre-omra/${o.id}`}
                    onClick={() => setOpen(false)}
                    className="block bg-white border rounded-xl p-3 hover:border-primary hover:shadow-md transition-all"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold text-sm text-gray-900 truncate">{o.agency_name}</p>
                        <p className="text-[11px] text-gray-500 truncate capitalize">
                          {o.formula_type || 'Séjour'} · {o.duration_nights ? `${o.duration_nights} nuits` : ''}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="font-bold text-primary text-base">{o.price_eur?.toLocaleString('fr-FR')} €</p>
                        <p className="text-[10px] text-gray-400">/ pers.</p>
                      </div>
                    </div>

                    <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-gray-600">
                      {o.date_start && (
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="w-3 h-3" /> {formatDate(o.date_start)}
                          {o.date_end && ` → ${formatDate(o.date_end)}`}
                        </span>
                      )}
                      {o.departure_city && (
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="w-3 h-3" /> {o.departure_city}
                        </span>
                      )}
                    </div>

                    {(o.hotel_makkah || o.hotel_medinah) && (
                      <p className="mt-1.5 inline-flex items-center gap-1 text-[11px] text-gray-600 truncate w-full">
                        <Hotel className="w-3 h-3 shrink-0" />
                        <span className="truncate">
                          {[o.hotel_makkah, o.hotel_medinah].filter(Boolean).join(' · ')}
                        </span>
                      </p>
                    )}

                    <p className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-primary">
                      Voir l'offre <ArrowRight className="w-3 h-3" />
                    </p>
                  </Link>
                ))}
                <button onClick={reset} className="w-full py-2 text-xs text-gray-500 hover:text-primary font-medium">
                  ↺ Recommencer une recherche
                </button>
              </div>
            )}

            {step === 'results' && !loading && offers.length === 0 && (
              <div className="flex flex-wrap gap-2">
                <button onClick={reset} className="px-4 py-2 rounded-full bg-primary text-white text-sm font-medium">
                  ↺ Recommencer
                </button>
              </div>
            )}
          </div>

          {/* Pied */}
          <div className="px-4 py-2 bg-white border-t text-center">
            <p className="text-[11px] text-gray-400">
              Recommandations basées sur {''}
              <span className="font-medium text-gray-500">omrabonsplans.fr</span> — offres en temps réel
            </p>
          </div>
        </div>
      )}
    </>
  );
};

export default AssistantOmra;
