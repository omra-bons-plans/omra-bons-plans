import React, { lazy, Suspense } from 'react';
// App v2.2.0 - PageSpeed optimized: lazy-load Toasters

// ⚡ PERF: Lazy-load non-critical toast components
const Toaster = lazy(() => import("@/components/ui/toaster").then(m => ({ default: m.Toaster })));
const Sonner = lazy(() => import("@/components/ui/sonner").then(m => ({ default: m.Toaster })));
import { TooltipProvider } from "@/components/ui/tooltip";
// QueryClient moved to main.tsx for single instance
import { BrowserRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";
import { AuthProvider } from "@/contexts/AuthContext";
import { AdminProvider } from "@/contexts/AdminContext";
import WhatsAppFAB from "@/components/WhatsAppFAB";
import AssistantOmra from "@/components/AssistantOmra";
import ErrorBoundary from "./components/ui/ErrorBoundary";
import ProtectedRoute from "./components/ui/ProtectedRoute";
import AdminRoute from "./components/ui/AdminRoute";
const ScrollToTop = lazy(() => import("./components/ui/ScrollToTop"));
const BackToTopButton = lazy(() => import("./components/ui/BackToTopButton"));
const CanonicalRedirect = lazy(() => import("./components/SEO/CanonicalRedirect"));

// Lazy load pages for better performance
const Index = lazy(() => import("./pages/Index"));
const Auth = lazy(() => import("./pages/Auth"));
const Profile = lazy(() => import("./pages/Profile"));
const MyAds = lazy(() => import("./pages/MyAds"));
const Settings = lazy(() => import("./pages/Settings"));
const Admin = lazy(() => import("./pages/Admin"));
const CategorySelection = lazy(() => import("./pages/publish/CategorySelection"));
const FormulaSelection = lazy(() => import("./pages/publish/FormulaSelection"));
const SejourDetails = lazy(() => import("./pages/publish/SejourDetails"));
const VolDetails = lazy(() => import("./pages/publish/VolDetails"));
const GuideDetails = lazy(() => import("./pages/publish/GuideDetails"));
const ChauffeurDetails = lazy(() => import("./pages/publish/ChauffeurDetails"));
const BabysittingDetails = lazy(() => import("./pages/publish/BabysittingDetails"));
const HebergementDetails = lazy(() => import("./pages/publish/HebergementDetails"));
const PlaceholderDetails = lazy(() => import("./pages/publish/PlaceholderDetails"));
const AdSummary = lazy(() => import("./pages/AdSummary"));
const AdDetails = lazy(() => import("./pages/AdDetails"));
const AdminAds = lazy(() => import("./pages/AdminAds"));
const AdminBlog = lazy(() => import("./pages/AdminBlog"));
const BlogEditor = lazy(() => import("./pages/BlogEditor"));
const Blog = lazy(() => import("./pages/Blog"));
const BlogPost = lazy(() => import("./pages/BlogPost"));
const BlogCategoryOrPost = lazy(() => import("./pages/BlogCategoryOrPost"));

const PublicProfile = lazy(() => import("./pages/PublicProfile"));
const Notifications = lazy(() => import("./pages/Notifications"));
const NotFound = lazy(() => import("./pages/NotFound"));
const About = lazy(() => import("./pages/About"));
const Contact = lazy(() => import("./pages/Contact"));
const PrayerTimes = lazy(() => import("./pages/PrayerTimes"));
const IslamicCalendar = lazy(() => import("./pages/IslamicCalendar"));
const RamadanHajjDates = lazy(() => import("./pages/RamadanHajjDates"));
const CategoryPage = lazy(() => import("./pages/CategoryPage"));
const AgencesListe = lazy(() => import("./pages/AgencesListe"));
const AgenceDetails = lazy(() => import("./pages/AgenceDetails"));
const ComparatifVisuel = lazy(() => import("./pages/ComparatifVisuel"));
const ComparatifAgences = lazy(() => import("./pages/ComparatifAgences"));
const Discussions = lazy(() => import("./pages/Discussions"));
const AdminTopicRequests = lazy(() => import("./pages/AdminTopicRequests"));
const AdminSecurityAudit = lazy(() => import("./pages/AdminSecurityAudit"));
const Search = lazy(() => import("./pages/Search"));
// ⚡ OPTIMIZED: Direct lazy load - shell-first added overhead
const ComparateurOmra = lazy(() => import("./pages/ComparateurOmra"));
const OfferDetails = lazy(() => import("./pages/OfferDetails"));
const AdminScrapers = lazy(() => import("./pages/AdminScrapers"));
const AdminOmraOffers = lazy(() => import("./pages/AdminOmraOffers"));
const AdminOmraManagement = lazy(() => import("./pages/AdminOmraManagement"));
const AdminHajjManagement = lazy(() => import("./pages/AdminHajjManagement"));
const Favoris = lazy(() => import("./pages/Favoris"));
const AdminAgencies = lazy(() => import("./pages/AdminAgencies"));
const AdminHotels = lazy(() => import("./pages/AdminHotels"));
const GuideOmraPasChere = lazy(() => import("./pages/GuideOmraPasChere"));
const SitemapXml = lazy(() => import("./pages/SitemapXml"));
const RitesOmra = lazy(() => import("./pages/RitesOmra"));
const Hajj2027 = lazy(() => import("./pages/Hajj2027"));
const OmraToutCompris = lazy(() => import("./pages/OmraToutCompris"));
const MeilleureAgenceOmra = lazy(() => import("./pages/MeilleureAgenceOmra"));
const ListeBagagesOmra = lazy(() => import("./pages/ListeBagagesOmra"));
const OmraRamadan = lazy(() => import("./pages/OmraRamadan"));
const PrixOmra = lazy(() => import("./pages/PrixOmra"));
const OmraFemmeSeule = lazy(() => import("./pages/OmraFemmeSeule"));
const VisaOmra = lazy(() => import("./pages/VisaOmra"));
const OmraVille = lazy(() => import("./pages/OmraVille"));
const OmraFamille = lazy(() => import("./pages/OmraFamille"));
const OmraSeniors = lazy(() => import("./pages/OmraSeniors"));
const OmraEnfants = lazy(() => import("./pages/OmraEnfants"));
const OmraBadal = lazy(() => import("./pages/OmraBadal"));
const DixDerniersJoursRamadan = lazy(() => import("./pages/DixDerniersJoursRamadan"));
const DefinitionOmra = lazy(() => import("./pages/DefinitionOmra"));
const QuandPartirOmra = lazy(() => import("./pages/QuandPartirOmra"));
const EtudePrixOmra2027 = lazy(() => import("./pages/EtudePrixOmra2027"));
const OmraDebutant = lazy(() => import("./pages/OmraDebutant"));
const ConditionsOmra = lazy(() => import("./pages/ConditionsOmra"));
const ComparateurOmraFrance = lazy(() => import("./pages/ComparateurOmraFrance"));
const OmraSaison = lazy(() => import("./pages/OmraSaison"));
const OmraSansAgence = lazy(() => import("./pages/OmraSansAgence"));
const GuideHajj4Ecoles = lazy(() => import("./pages/GuideHajj4Ecoles"));
const HotelsListe = lazy(() => import("./pages/HotelsListe"));
const HotelDetails = lazy(() => import("./pages/HotelDetails"));
const HorairesPriereVille = lazy(() => import("./pages/HorairesPriereVille"));
const QuranIndex = lazy(() => import("./pages/QuranIndex"));
const SourateDetail = lazy(() => import("./pages/SourateDetail"));

// Loading component
const PageLoader = () => (
  <div className="min-h-screen flex items-center justify-center">
    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
  </div>
);

// ⚡ REMOVED: QueryClient is already created in main.tsx - no duplicate needed

// Page transition : rejoue une animation d'entrée à chaque navigation (toutes les pages)
const PageTransition = ({ children }: { children: React.ReactNode }) => {
  const location = useLocation();
  return (
    <div key={location.pathname} className="page-enter">
      {children}
    </div>
  );
};

const App = () => (
  <ErrorBoundary>
      <AuthProvider>
        <AdminProvider>
          <TooltipProvider>
            {/* ⚡ PERF: Toasters lazy-loaded, won't block LCP */}
            <Suspense fallback={null}>
              <Toaster />
              <Sonner />
            </Suspense>
            <BrowserRouter>
              <ScrollToTop />
              <Suspense fallback={<PageLoader />}>
                <CanonicalRedirect>
                  <PageTransition>
                  <Routes>
                  {/* Sitemap dynamique - doit être avant les autres routes */}
                  <Route path="/sitemap.xml" element={<SitemapXml />} />
                  
                  {/* Comparateur Omra & Hajj */}
                  <Route path="/" element={<ComparateurOmra />} />
                  <Route path="/omra" element={<Navigate to="/" replace />} />
                  <Route path="/hajj" element={<ComparateurOmra />} />
                  
                  {/* Pages de détails d'offres individuelles */}
                  <Route path="/offre-omra/:id" element={<OfferDetails />} />
                  <Route path="/offre-hajj/:id" element={<OfferDetails />} />
                  
                  <Route path="/bons-plans" element={<Index />} />
                  <Route path="/auth" element={<Auth />} />
                  <Route path="/profile" element={
                    <ProtectedRoute>
                      <Profile />
                    </ProtectedRoute>
                  } />
                  <Route path="/my-ads" element={
                    <ProtectedRoute>
                      <MyAds />
                    </ProtectedRoute>
                  } />
                  <Route path="/settings" element={
                    <ProtectedRoute>
                      <Settings />
                    </ProtectedRoute>
                  } />
                  <Route path="/admin" element={
                    <AdminRoute>
                      <Admin />
                    </AdminRoute>
                  } />
                  <Route path="/publish" element={
                    <ProtectedRoute>
                      <CategorySelection />
                    </ProtectedRoute>
                  } />
                  <Route path="/publish/formula" element={
                    <ProtectedRoute>
                      <FormulaSelection />
                    </ProtectedRoute>
                  } />
                  <Route path="/publish/sejours" element={
                    <ProtectedRoute>
                      <SejourDetails />
                    </ProtectedRoute>
                  } />
                  <Route path="/publish/vols" element={
                    <ProtectedRoute>
                      <VolDetails />
                    </ProtectedRoute>
                  } />
                  <Route path="/publish/guides" element={
                    <ProtectedRoute>
                      <GuideDetails />
                    </ProtectedRoute>
                  } />
                  <Route path="/publish/chauffeurs" element={
                    <ProtectedRoute>
                      <ChauffeurDetails />
                    </ProtectedRoute>
                  } />
                  <Route path="/publish/babysitting" element={
                    <ProtectedRoute>
                      <BabysittingDetails />
                    </ProtectedRoute>
                  } />
                  <Route path="/publish/hebergement" element={
                    <ProtectedRoute>
                      <HebergementDetails />
                    </ProtectedRoute>
                  } />
                  <Route path="/publish/placeholder" element={
                    <ProtectedRoute>
                      <PlaceholderDetails />
                    </ProtectedRoute>
                  } />
                  <Route path="/ad-summary/:id" element={
                    <ProtectedRoute>
                      <AdSummary />
                    </ProtectedRoute>
                  } />
                  <Route path="/ad/:id" element={<AdDetails />} />
                  <Route path="/category/:category" element={<CategoryPage />} />
                  <Route path="/profile/:slug" element={<PublicProfile />} />
                  <Route path="/blog" element={<Blog />} />
                  <Route path="/blog/:category" element={<BlogCategoryOrPost />} />
                  <Route path="/blog/:category/:slug" element={<BlogPost />} />
                  <Route path="/discussions" element={<Discussions />} />
                  <Route path="/admin/topic-requests" element={
                    <AdminRoute>
                      <AdminTopicRequests />
                    </AdminRoute>
                  } />
                   <Route path="/admin/security-audit" element={
                     <AdminRoute>
                       <AdminSecurityAudit />
                     </AdminRoute>
                   } />
                   <Route path="/admin/scrapers" element={
                     <AdminRoute>
                       <AdminScrapers />
                     </AdminRoute>
                   } />
                   <Route path="/admin/omra-offers" element={
                     <AdminRoute>
                       <AdminOmraOffers />
                     </AdminRoute>
                   } />
                   <Route path="/admin/omra-management" element={
                     <AdminRoute>
                       <AdminOmraManagement />
                     </AdminRoute>
                   } />
                   <Route path="/admin/hajj-management" element={
                     <AdminRoute>
                       <AdminHajjManagement />
                     </AdminRoute>
                   } />
                   <Route path="/admin/agencies" element={
                     <AdminRoute>
                       <AdminAgencies />
                     </AdminRoute>
                   } />
                   <Route path="/admin/hotels" element={
                     <AdminRoute>
                       <AdminHotels />
                     </AdminRoute>
                   } />
                   <Route path="/admin/ads" element={
                    <AdminRoute>
                      <AdminAds />
                    </AdminRoute>
                  } />
                  <Route path="/admin/blog" element={
                    <AdminRoute>
                      <AdminBlog />
                    </AdminRoute>
                  } />
                  <Route path="/admin/blog/new" element={
                    <AdminRoute>
                      <BlogEditor />
                    </AdminRoute>
                  } />
                  <Route path="/admin/blog/edit/:id" element={
                    <AdminRoute>
                      <BlogEditor />
                    </AdminRoute>
                  } />
                  <Route path="/notifications" element={
                    <ProtectedRoute>
                      <Notifications />
                    </ProtectedRoute>
                  } />
                  <Route path="/about" element={<About />} />
                  <Route path="/contact" element={<Contact />} />
                  <Route path="/prayer-times" element={<PrayerTimes />} />
                  <Route path="/horaires-priere/:ville" element={<HorairesPriereVille />} />
                  <Route path="/coran" element={<QuranIndex />} />
                  <Route path="/coran/:sourate" element={<SourateDetail />} />
                  <Route path="/islamic-calendar" element={<IslamicCalendar />} />
                  <Route path="/ramadan-hajj-dates" element={<RamadanHajjDates />} />
                  <Route path="/comparatif-agences" element={<ComparatifAgences />} />
                  <Route path="/agences-liste" element={<AgencesListe />} />
                  <Route path="/agence-details/:agencyName" element={<AgenceDetails />} />
                   <Route path="/comparatif-visuel" element={<ComparatifVisuel />} />
                   <Route path="/guide-omra-pas-chere" element={<GuideOmraPasChere />} />
                   <Route path="/rites-omra" element={<RitesOmra />} />
                   <Route path="/hajj-2027" element={<Hajj2027 />} />
                   <Route path="/hajj-2026" element={<Navigate to="/hajj-2027" replace />} />
                   <Route path="/omra-tout-compris" element={<OmraToutCompris />} />
                   <Route path="/meilleure-agence-omra" element={<MeilleureAgenceOmra />} />
                   <Route path="/liste-bagages-omra" element={<ListeBagagesOmra />} />
                   <Route path="/omra-ramadan-2027" element={<OmraRamadan />} />
                   <Route path="/omra-ramadan-2026" element={<Navigate to="/omra-ramadan-2027" replace />} />
                   <Route path="/prix-omra-2027" element={<PrixOmra />} />
                   <Route path="/omra-femme-seule" element={<OmraFemmeSeule />} />
                   <Route path="/visa-omra-france" element={<VisaOmra />} />
                   <Route path="/omra-depuis-paris" element={<OmraVille />} />
                   <Route path="/omra-depuis-lyon" element={<OmraVille />} />
                   <Route path="/omra-depuis-marseille" element={<OmraVille />} />
                   <Route path="/omra-depuis-toulouse" element={<OmraVille />} />
                   <Route path="/omra-depuis-nice" element={<OmraVille />} />
                   <Route path="/omra-depuis-bordeaux" element={<OmraVille />} />
                   <Route path="/omra-depuis-strasbourg" element={<OmraVille />} />
                   <Route path="/omra-depuis-lille" element={<OmraVille />} />
                   <Route path="/omra-depuis-nantes" element={<OmraVille />} />
                   <Route path="/omra-depuis-rennes" element={<OmraVille />} />
                   <Route path="/omra-depuis-montpellier" element={<OmraVille />} />
                   <Route path="/omra-depuis-grenoble" element={<OmraVille />} />
                   <Route path="/omra-depuis-metz" element={<OmraVille />} />
                   <Route path="/omra-depuis-clermont-ferrand" element={<OmraVille />} />
                   <Route path="/omra-en-octobre-2026" element={<OmraSaison />} />
                   <Route path="/omra-en-novembre-2026" element={<OmraSaison />} />
                   <Route path="/omra-en-decembre-2026" element={<OmraSaison />} />
                   <Route path="/omra-en-janvier-2027" element={<OmraSaison />} />
                   <Route path="/omra-en-fevrier-2027" element={<OmraSaison />} />
                   <Route path="/omra-en-mars-2027" element={<OmraSaison />} />
                   <Route path="/omra-en-avril-2027" element={<OmraSaison />} />
                   <Route path="/omra-en-mai-2027" element={<OmraSaison />} />
                   <Route path="/omra-en-juin-2027" element={<OmraSaison />} />
                   <Route path="/omra-en-juillet-2027" element={<OmraSaison />} />
                   <Route path="/omra-en-aout-2027" element={<OmraSaison />} />
                   <Route path="/omra-en-septembre-2027" element={<OmraSaison />} />
                   <Route path="/omra-en-octobre-2027" element={<OmraSaison />} />
                   <Route path="/omra-sans-agence" element={<OmraSansAgence />} />
                   <Route path="/omra-famille" element={<OmraFamille />} />
                   <Route path="/omra-seniors" element={<OmraSeniors />} />
                   <Route path="/omra-enfants" element={<OmraEnfants />} />
                   <Route path="/omra-badal" element={<OmraBadal />} />
                   <Route path="/10-derniers-jours-ramadan" element={<DixDerniersJoursRamadan />} />
                   <Route path="/definition-omra" element={<DefinitionOmra />} />
                   <Route path="/quand-partir-omra" element={<QuandPartirOmra />} />
                   <Route path="/etude-prix-omra-2027" element={<EtudePrixOmra2027 />} />
                   <Route path="/omra-debutant" element={<OmraDebutant />} />
                   <Route path="/conditions-omra" element={<ConditionsOmra />} />
                   <Route path="/comparateur-omra-france" element={<ComparateurOmraFrance />} />
                   <Route path="/guide-hajj-4-ecoles" element={<GuideHajj4Ecoles />} />
                   <Route path="/les-hotels" element={<HotelsListe />} />
                   <Route path="/hotel/:hotelId" element={<HotelDetails />} />
                   {/* Redirection de la version accentuée vers la version canonique sans accent */}
                   <Route path="/guide-hajj-4-écoles" element={<Navigate to="/guide-hajj-4-ecoles" replace />} />
                   <Route path="/search" element={<Search />} />
                   <Route path="/favoris" element={<Favoris />} />
                   <Route path="/comparateur-omra" element={<Navigate to="/omra" replace />} />
                   
                   {/* Redirections vers les URLs françaises */}
                  <Route path="/a-propos" element={<Navigate to="/about" replace />} />
                  <Route path="/calendrier-islamique" element={<Navigate to="/islamic-calendar" replace />} />
                  <Route path="/dates-ramadan-hajj" element={<Navigate to="/ramadan-hajj-dates" replace />} />
                  <Route path="/horaires-prieres" element={<Navigate to="/prayer-times" replace />} />
                  
                  {/* Redirections des services vers les catégories */}
                  <Route path="/services/babysitting-omra" element={<Navigate to="/category/babysitting" replace />} />
                  <Route path="/services/guides-omra" element={<Navigate to="/category/guides" replace />} />
                  <Route path="/services/hebergement-omra" element={<Navigate to="/category/hebergement" replace />} />
                  <Route path="/services/sejours-omra" element={<Navigate to="/category/sejours" replace />} />
                  <Route path="/services/transport-omra" element={<Navigate to="/category/chauffeurs" replace />} />
                  <Route path="/services/vols-omra" element={<Navigate to="/category/vols" replace />} />
                  
                  {/* Redirections pour les anciennes URLs obsolètes */}
                  <Route path="/home" element={<Navigate to="/omra" replace />} />
                  <Route path="/test" element={<Navigate to="/omra" replace />} />
                  <Route path="/checkout" element={<Navigate to="/omra" replace />} />
                  <Route path="/all-ads" element={<Navigate to="/omra" replace />} />
                  
                  {/* Anciennes archives de blog */}
                  <Route path="/2019" element={<Navigate to="/blog" replace />} />
                  <Route path="/2019/06" element={<Navigate to="/blog" replace />} />
                  <Route path="/2019/07" element={<Navigate to="/blog" replace />} />
                  
                  {/* Anciens articles de blog en anglais vers blog */}
                  <Route path="/competitive-analysis-for-entrepreneurs" element={<Navigate to="/blog" replace />} />
                  <Route path="/five-ways-to-create-your-classified-ad-that-will-stand-out" element={<Navigate to="/blog" replace />} />
                  <Route path="/how-to-choose-best-laptops-under-30000-in-2018" element={<Navigate to="/blog" replace />} />
                  <Route path="/how-to-create-listing-that-gets-traffic" element={<Navigate to="/blog" replace />} />
                  <Route path="/how-to-do-market-research-for-to-sell-faster" element={<Navigate to="/blog" replace />} />
                  <Route path="/how-to-explode-your-leads-with-local-search" element={<Navigate to="/blog" replace />} />
                  <Route path="/how-to-leverage-contests-to-generate-thousands-of-leads-10" element={<Navigate to="/blog" replace />} />
                  <Route path="/how-to-place-an-ad-for-immigration-advertising" element={<Navigate to="/blog" replace />} />
                  <Route path="/increase-your-business-leads-with-classified-advertising" element={<Navigate to="/blog" replace />} />
                  <Route path="/three-powerful-tricks-for-online-classified-advertising" element={<Navigate to="/blog" replace />} />
                  <Route path="/use-the-right-partner-to-sell-your-products" element={<Navigate to="/blog" replace />} />
                  <Route path="/why-online-free-classified-sites-are-essential-for-marketing" element={<Navigate to="/blog" replace />} />
                  
                   {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
                   <Route path="*" element={<NotFound />} />
                   </Routes>
                  </PageTransition>
                 </CanonicalRedirect>
               </Suspense>
                <BackToTopButton />
                <WhatsAppFAB />
                <AssistantOmra />
             </BrowserRouter>
          </TooltipProvider>
        </AdminProvider>
      </AuthProvider>
  </ErrorBoundary>
);

export default App;