import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Footer from '../components/Footer';
import Platter3DCard, { type HeroDish } from '../components/Platter3DCard';
import BrandLogo from '../components/BrandLogo';
import { ProductImage } from '../components/ProductImage';
import { useProductImages } from '../utils/useProductImages';
import { useMenuPrices } from '../utils/menuPriceManager';
import { getActiveUser, getEmployeeWorkModule } from '../cryptography/cryptoSession';
import { useBestsellers } from '../utils/useBestsellers';
import { isFoodDish } from '../utils/productClassification';


/**
 * Hand-written tasting notes for the dishes we have photographed and written up.
 *
 * This is copy, not a running order. Which dishes appear on the shelf, and in what order, is
 * decided by `useBestsellers` from real order history — a dish with no note here still earns its
 * slide and simply shows its own menu description instead. The notes are keyed by product id so
 * they follow a dish up and down the ranking.
 */
interface EditorialNote {
  subheading: string;
  tastingNotes: string;
  serves: string;
  flavorProfile: string;
  highlights: string[];
}

const EDITORIAL_NOTES: Record<string, EditorialNote> = {
  'mixed-seafoods-bowl-699': {
    subheading: 'The Iconic Coastal Cajun Boil',
    tastingNotes: 'An abundance of wild mud crabs, plump tiger prawns, and sea mussels drenched in our signature garlic-cajun reduction. Cooked fresh upon order with sweet Batangas corn.',
    serves: '2 to 3 Persons',
    flavorProfile: 'Aromatic Roasted Garlic & Mild Cajun Spice',
    highlights: ['Wild Mud Crabs', 'Plump Tiger Prawns', 'Sweet Batangas Corn', 'Signature Cajun Sauce'],
  },
  'all-shrimp-tray-1099': {
    subheading: 'Pure Tiger Prawn Indulgence',
    tastingNotes: 'Over a kilogram of succulent tiger prawns bathed in golden clarified butter and minced native garlic. Designed specifically for gatherings and shrimp lovers.',
    serves: '4 to 6 Persons',
    flavorProfile: 'Rich Golden Garlic Butter Glaze',
    highlights: ['100% Tiger Prawns', 'Clarified Butter Reduction', 'Party Celebration Tray', 'Peeled-to-Dip Ease'],
  },
  'mixed-seafoods-tray-1199': {
    subheading: 'The Ultimate Filipino Celebration Platter',
    tastingNotes: 'Our grandest presentation on an authentic woven bamboo bilao. Loaded to the brim with giant crabs, jumbo prawns, clams, and sweet corn. The undisputed centerpiece for any feast.',
    serves: '6 to 8 Persons',
    flavorProfile: 'Special House Bilao Seasoning',
    highlights: ['Giant Coastal Crabs', 'Whole Bamboo Bilao Platter', 'Thermal Heat Packaging', 'Complimentary Garlic Dip'],
  },
  'all-shrimp-alacarte-199': {
    subheading: 'Gourmet Sautéed Prawns for One',
    tastingNotes: 'A satisfying solo portion of succulent prawns tossed vigorously in our savory garlic butter glaze. Perfect for lunch pairings or quick late-night seafood cravings.',
    serves: 'Solo Delight (1 Person)',
    flavorProfile: 'Garlic Butter Glazed Prawns',
    highlights: ['Solo Friendly', 'Rapid Wok Sautéed', 'Pairs with Garlic Rice', 'Crispy Golden Tail'],
  },
  'all-shrimp-bowl-699': {
    subheading: 'The Sharing Bowl of Garlic Butter Prawns',
    tastingNotes: 'A deep bowl heaped with whole tiger prawns and ladled over with the rich garlic butter they were cooked in. Built for a table that wants to keep reaching back in.',
    serves: '2 to 3 Persons',
    flavorProfile: 'Deep Garlic Butter & Mild Cajun',
    highlights: ['Whole Tiger Prawns', 'Extra Sauce to Spoon', 'Sharing Portion', 'Pairs with Garlic Rice'],
  },
  'mixed-seafoods-alacarte-99': {
    subheading: 'The Mini Medley Starter',
    tastingNotes: 'A compact sampler of everything the boil does best — crab, prawn, mussels, and sweet corn in one portion. The easiest way to meet the menu for the first time.',
    serves: 'Solo Delight (1 Person)',
    flavorProfile: 'Signature Garlic-Cajun Reduction',
    highlights: ['Crab, Prawn & Mussels', 'Sweet Corn', 'First-Timer Portion', 'Budget-Friendly Value'],
  },
  'chicken-pastil-35': {
    subheading: 'Authentic Mindanao-Style Kagikit',
    tastingNotes: 'Tender shredded chicken slow-simmered for four hours in native ginger, garlic, and annatto aromatics. A hearty, flavorful staple wrapped hot and ready to savor.',
    serves: 'Hearty Solo Meal',
    flavorProfile: 'Savory Slow-Simmered Native Spices',
    highlights: ['4-Hour Slow Simmer', 'Mindanao Kagikit Recipe', 'Steamed Rice Pairing', 'Budget-Friendly Value'],
  },
};

/** How many plates the editorial spread holds. */
const SHELF_SIZE = 6;

/** How many of the top dishes the hero platter turns through. */
const HERO_PLATTER_SIZE = 3;

/**
 * The shelf shown when the bestseller endpoint cannot be reached — our own pick of dishes, in our
 * own order, so a visitor on a flaky connection still sees a storefront rather than a blank band.
 * Food only, by the same rule the server applies.
 */
const FALLBACK_SHELF_IDS = [
  'mixed-seafoods-bowl-699',
  'all-shrimp-tray-1099',
  'mixed-seafoods-tray-1199',
  'all-shrimp-bowl-699',
  'all-shrimp-alacarte-199',
  'chicken-pastil-35',
];

const FAQ_LIST = [
  {
    q: 'How do I place an order for delivery or pickup?',
    a: 'Click "Order Now" anywhere on this page to enter our storefront. Select your items, customize your spice level and add-ons, enter your delivery address, and proceed with online payment or cash on delivery.'
  },
  {
    q: 'How far in advance should I place my order?',
    a: 'For regular dining, we recommend placing orders 1 to 2 hours before your desired mealtime. For large gatherings, corporate orders, or weekend feasts, reserving 1 day in advance guarantees your preferred delivery window.'
  },
  {
    q: 'Which areas in Metro Manila are covered for delivery?',
    a: 'We deliver across Metro Manila directly from our active flagship branch in Caloocan City. All orders are packed in thermal insulated bags to ensure your food arrives piping hot.'
  },
  {
    q: 'Can I customize the spice levels and ingredients?',
    a: 'Yes. You can select your preferred spice profile—Original Garlic Butter, Mild Cajun, or Extra Spicy—and add extra crab portions, prawns, corn, or garlic rice directly in your order summary.'
  },
  {
    q: 'Do you offer catering services for events and parties?',
    a: 'Yes, we provide bilao orders and on-site seafood boil stations for celebrations, birthdays, and corporate events. Contact our hotline at (02) 8888-SEAFOOD for custom arrangements.'
  }
];

export const LandingPage: React.FC = () => {
  const navigate = useNavigate();
  const [isScrolled, setIsScrolled] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);
  const [activeUser, setActiveUser] = useState<ReturnType<typeof getActiveUser>>(null);
  const [showScrollTop, setShowScrollTop] = useState(false);

  const employeeModule = activeUser ? getEmployeeWorkModule(activeUser.role) : null;
  const isEmployee = Boolean(employeeModule);

  // Dynamic Product Catalog & Real-Time Images
  const { menuItems } = useProductImages();
  const { getEffectivePrice } = useMenuPrices();

  // Who the bestsellers are is decided from real order frequency, dishes only.
  const { bestsellers } = useBestsellers(SHELF_SIZE);

  // Slideable Magazine State
  const [activeSlide, setActiveSlide] = useState(0);
  const [isSlidePaused, setIsSlidePaused] = useState(false);
  const touchStartXRef = useRef<number | null>(null);

  /**
   * The shelf, ordered by how often guests actually order each dish.
   *
   * The server decides the ranking and the eligibility — it counts how many separate orders each
   * dish appeared in and keeps drinks and add-ons out of the running. This only dresses the result:
   * the dish's live catalog image and any price override it carries, plus our tasting notes where
   * we have written them. Nothing here re-sorts or re-filters, so what a visitor reads is what the
   * order history says.
   */
  const magazineItems = useMemo(() => {
    const catalogById = new Map(menuItems.map((item) => [item.id, item]));

    // Rank the real history when we have it; otherwise fall back to our own curated shelf, with
    // every count left at zero so nothing claims a bestseller badge it has not earned.
    const ranked: Array<{
      id: string;
      name: string;
      description: string;
      category: string;
      image: string;
      price: number;
      rank: number;
      orderCount: number;
      unitsSold: number;
    }> = bestsellers.length > 0
      ? bestsellers.map((dish) => ({
          id: dish.id,
          name: dish.name,
          description: dish.description || '',
          category: dish.category || 'Seafoods',
          image: dish.image || '',
          price: dish.price,
          rank: dish.rank,
          orderCount: dish.orderCount,
          unitsSold: dish.unitsSold,
        }))
      : FALLBACK_SHELF_IDS
          .map((id) => catalogById.get(id))
          .filter((product): product is NonNullable<typeof product> => !!product && isFoodDish(product))
          .map((product, index) => ({
            id: product.id,
            name: product.name,
            description: product.description || '',
            category: product.category || 'Seafoods',
            image: product.image || '',
            price: product.price,
            rank: index + 1,
            orderCount: 0,
            unitsSold: 0,
          }));

    return ranked.map((dish) => {
      // The catalog carries the live image and its bundled offline fallback; the ranking payload
      // carries only a URL, so prefer the catalog entry wherever the dish is one we ship with.
      const catalogEntry = catalogById.get(dish.id);
      const note = EDITORIAL_NOTES[dish.id];

      return {
        id: dish.id,
        name: dish.name,
        category: dish.category,
        image: catalogEntry?.image || dish.image,
        bundledImage: catalogEntry?.bundledImage,
        effectivePrice: getEffectivePrice(dish.id, catalogEntry?.price ?? dish.price),
        rank: dish.rank,
        orderCount: dish.orderCount,
        unitsSold: dish.unitsSold,
        // A dish only gets called a bestseller once the orders say so. A dish still waiting for
        // its first order is on the shelf because we put it there, and says exactly that.
        badge: dish.orderCount > 0
          ? (dish.rank === 1 ? 'No. 1 Bestseller' : `No. ${dish.rank} Most Ordered`)
          : 'Our Pick',
        // Left undefined without a write-up: the category already sits above the dish name, and
        // repeating it as a subheading reads like a glitch.
        subheading: note?.subheading,
        // Our write-up where we have one, the dish's own menu description otherwise.
        tastingNotes: note?.tastingNotes || dish.description,
        // Left undefined for dishes we have not written up, so the spread drops the row rather
        // than inventing a portion size or a flavour note for it.
        serves: note?.serves,
        flavorProfile: note?.flavorProfile,
        highlights: note?.highlights,
      };
    });
  }, [bestsellers, menuItems, getEffectivePrice]);

  // The hero platter shows only the genuine top of the ranking, not the whole shelf.
  const heroDishes = useMemo<HeroDish[]>(
    () => magazineItems.slice(0, HERO_PLATTER_SIZE).map((item) => ({
      id: item.id,
      name: item.name,
      image: item.image,
      bundledImage: item.bundledImage,
      price: item.effectivePrice,
      category: item.category,
      rank: item.rank,
      orderCount: item.orderCount,
    })),
    [magazineItems],
  );

  const totalSlides = magazineItems.length;

  // The shelf is re-ranked once the order history arrives, so an index parked on a longer list
  // would otherwise point past the end of a shorter one. Clamped on read rather than corrected in
  // state, so a shrinking shelf never renders a blank slide for one frame.
  const currentSlide = totalSlides === 0 ? 0 : Math.min(activeSlide, totalSlides - 1);

  const nextSlide = useCallback(() => {
    if (totalSlides === 0) return;
    setActiveSlide((prev) => (prev + 1) % totalSlides);
  }, [totalSlides]);

  const prevSlide = useCallback(() => {
    if (totalSlides === 0) return;
    setActiveSlide((prev) => (prev - 1 + totalSlides) % totalSlides);
  }, [totalSlides]);

  const goToSlide = (idx: number) => {
    if (idx >= 0 && idx < totalSlides) {
      setActiveSlide(idx);
    }
  };

  // Auto-play slide advance with hover pause
  useEffect(() => {
    if (isSlidePaused || totalSlides <= 1) return;
    const timer = setInterval(() => {
      setActiveSlide((prev) => (prev + 1) % totalSlides);
    }, 6000);
    return () => clearInterval(timer);
  }, [isSlidePaused, totalSlides]);

  // Touch swipe support for mobile/tablet brochure flipping
  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartXRef.current = e.touches[0].clientX;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartXRef.current === null) return;
    const diff = touchStartXRef.current - e.changedTouches[0].clientX;
    if (Math.abs(diff) > 45) {
      if (diff > 0) nextSlide();
      else prevSlide();
    }
    touchStartXRef.current = null;
  };

  const handleFeaturedOrder = (item: { name: string }) => {
    if (isEmployee && employeeModule) {
      navigate(employeeModule.route);
      return;
    }
    navigate(`/customer?search=${encodeURIComponent(item.name)}`);
  };

  // Typewriter and bottom highlight line animation for "Bayan."
  const [typedWord, setTypedWord] = useState('');
  const [isLineDrawn, setIsLineDrawn] = useState(false);

  useEffect(() => {
    const fullWord = 'Bayan.';
    let timeoutId: ReturnType<typeof setTimeout>;
    let isCancelled = false;

    const runTypewriter = () => {
      let currentIdx = 0;
      setIsLineDrawn(false);
      setTypedWord('');

      const typeNextChar = () => {
        if (isCancelled) return;
        if (currentIdx <= fullWord.length) {
          setTypedWord(fullWord.slice(0, currentIdx));
          if (currentIdx === fullWord.length) {
            // Finished spelling Bayan. -> trigger underline highlight
            timeoutId = setTimeout(() => {
              if (isCancelled) return;
              setIsLineDrawn(true);

              // Hold full highlight for 3.5 seconds before restarting loop
              timeoutId = setTimeout(() => {
                if (isCancelled) return;
                deleteChars();
              }, 3500);
            }, 120);
          } else {
            currentIdx++;
            timeoutId = setTimeout(typeNextChar, 140);
          }
        }
      };

      const deleteChars = () => {
        if (isCancelled) return;
        setIsLineDrawn(false);
        let delIdx = fullWord.length;

        const delNextChar = () => {
          if (isCancelled) return;
          if (delIdx >= 0) {
            setTypedWord(fullWord.slice(0, delIdx));
            if (delIdx === 0) {
              timeoutId = setTimeout(runTypewriter, 500);
            } else {
              delIdx--;
              timeoutId = setTimeout(delNextChar, 60);
            }
          }
        };

        timeoutId = setTimeout(delNextChar, 250);
      };

      timeoutId = setTimeout(typeNextChar, 400);
    };

    runTypewriter();

    return () => {
      isCancelled = true;
      clearTimeout(timeoutId);
    };
  }, []);

  useEffect(() => {
    setActiveUser(getActiveUser());
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 20);
      setShowScrollTop(window.scrollY > 400);
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleNavClick = (e: React.MouseEvent<HTMLElement>, targetId: string) => {
    e.preventDefault();
    if (targetId === 'hero') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      const el = document.getElementById(targetId);
      if (el) {
        const headerOffset = 80;
        const elementPosition = el.getBoundingClientRect().top;
        const offsetPosition = elementPosition + window.pageYOffset - headerOffset;
        window.scrollTo({
          top: offsetPosition,
          behavior: 'smooth',
        });
      }
    }
    setIsMobileMenuOpen(false);
  };

  const handleOrderOnline = (e?: React.MouseEvent) => {
    if (e) e.preventDefault();
    if (isEmployee && employeeModule) {
      navigate(employeeModule.route);
      return;
    }
    navigate('/customer');
  };

  const toggleFaq = (index: number) => {
    setOpenFaqIndex(openFaqIndex === index ? null : index);
  };

  return (
    <div className="landing-page min-h-screen bg-white text-slate-800 font-sans antialiased selection:bg-[#FF6900] selection:text-[#2b180c]">
      {/* 1. HEADER */}
      <header
        className={`sticky top-0 z-50 w-full transition-all duration-300 ${isScrolled
          ? 'bg-white/95 backdrop-blur-md shadow-sm border-b border-orange-100 py-3.5'
          : 'bg-white border-b border-slate-100 py-4.5'
          }`}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex items-center justify-between">
          {/* Revamped Aesthetic Typographic Brand Logo */}
          <BrandLogo variant="light" size="md" onClick={(e) => handleNavClick(e, 'hero')} />

          {/* Desktop Navigation Links */}
          <nav className="hidden lg:flex items-center gap-8 text-sm font-semibold text-slate-600">
            <a href="#hero" onClick={(e) => handleNavClick(e, 'hero')} className="relative py-1 text-slate-600 hover:text-orange-600 transition-colors duration-200 group">
              Home
              <span className="absolute bottom-0 left-0 w-0 h-[2px] bg-[#FF6900] transition-all duration-300 ease-out group-hover:w-full rounded-full" />
            </a>
            <a href="#featured" onClick={(e) => handleNavClick(e, 'featured')} className="relative py-1 text-slate-600 hover:text-orange-600 transition-colors duration-200 group">
              Bestsellers
              <span className="absolute bottom-0 left-0 w-0 h-[2px] bg-[#FF6900] transition-all duration-300 ease-out group-hover:w-full rounded-full" />
            </a>
            <a href="#standards" onClick={(e) => handleNavClick(e, 'standards')} className="relative py-1 text-slate-600 hover:text-orange-600 transition-colors duration-200 group">
              Our Standard
              <span className="absolute bottom-0 left-0 w-0 h-[2px] bg-[#FF6900] transition-all duration-300 ease-out group-hover:w-full rounded-full" />
            </a>
            <a href="#our-story" onClick={(e) => handleNavClick(e, 'our-story')} className="relative py-1 text-slate-600 hover:text-orange-600 transition-colors duration-200 group">
              Our Story
              <span className="absolute bottom-0 left-0 w-0 h-[2px] bg-[#FF6900] transition-all duration-300 ease-out group-hover:w-full rounded-full" />
            </a>
            <a href="#branches" onClick={(e) => handleNavClick(e, 'branches')} className="relative py-1 text-slate-600 hover:text-orange-600 transition-colors duration-200 group">
              Branches
              <span className="absolute bottom-0 left-0 w-0 h-[2px] bg-[#FF6900] transition-all duration-300 ease-out group-hover:w-full rounded-full" />
            </a>
            <a href="#faqs" onClick={(e) => handleNavClick(e, 'faqs')} className="relative py-1 text-slate-600 hover:text-orange-600 transition-colors duration-200 group">
              FAQs
              <span className="absolute bottom-0 left-0 w-0 h-[2px] bg-[#FF6900] transition-all duration-300 ease-out group-hover:w-full rounded-full" />
            </a>
          </nav>

          {/* Header Action Button */}
          <div className="hidden sm:flex items-center gap-3">
            {activeUser ? (
              <Link
                to={
                  employeeModule
                    ? employeeModule.route
                    : '/account'
                }
                className="bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold px-3.5 py-2.5 rounded-xl transition-colors truncate max-w-[160px]"
                title={employeeModule ? `Go to ${employeeModule.label}` : 'Account'}
              >
                {activeUser.fullname || (employeeModule ? employeeModule.shortLabel : 'Account')}
              </Link>
            ) : (
              <Link
                to="/login"
                className="bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold px-5 py-2.5 rounded-xl shadow-sm hover:shadow-md transition-all active:scale-95"
              >
                Login / Register
              </Link>
            )}
          </div>

          {/* Mobile Hamburger Menu Button */}
          <button
            onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
            className="lg:hidden p-1.5 text-slate-800 hover:text-orange-600 transition-colors focus:outline-none flex items-center justify-center cursor-pointer"
            aria-label="Toggle Navigation Menu"
          >
            {isMobileMenuOpen ? (
              <svg className="w-6.5 h-6.5 text-orange-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2" d="M6 18L18 6M6 6l12 12" />
              </svg>
            ) : (
              <svg className="w-6.5 h-6.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2" d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            )}
          </button>
        </div>

        {/* Mobile Dropdown Menu */}
        {isMobileMenuOpen && (
          <div className="lg:hidden bg-white border-t border-slate-100 px-6 py-5 shadow-lg space-y-4 text-left">
            <nav className="flex flex-col gap-3 font-semibold text-slate-700 text-sm">
              <a href="#hero" onClick={(e) => handleNavClick(e, 'hero')} className="hover:text-orange-600 py-1">Home</a>
              <a href="#featured" onClick={(e) => handleNavClick(e, 'featured')} className="hover:text-orange-600 py-1">Bestsellers</a>
              <a href="#standards" onClick={(e) => handleNavClick(e, 'standards')} className="hover:text-orange-600 py-1">Our Standard</a>
              <a href="#our-story" onClick={(e) => handleNavClick(e, 'our-story')} className="hover:text-orange-600 py-1">Our Story</a>
              <a href="#branches" onClick={(e) => handleNavClick(e, 'branches')} className="hover:text-orange-600 py-1">Branches</a>
              <a href="#faqs" onClick={(e) => handleNavClick(e, 'faqs')} className="hover:text-orange-600 py-1">FAQs</a>
            </nav>
            <div className="pt-3 border-t border-slate-100 space-y-2">
              <button
                onClick={(e) => {
                  setIsMobileMenuOpen(false);
                  handleOrderOnline(e);
                }}
                className="block w-full text-center bg-orange-600 hover:bg-orange-700 text-white font-bold py-2.5 rounded-xl text-sm cursor-pointer uppercase tracking-wider"
              >
                {isEmployee && employeeModule ? employeeModule.shortLabel : 'Order Now'}
              </button>
              {!activeUser && (
                <Link
                  to="/login"
                  onClick={() => setIsMobileMenuOpen(false)}
                  className="block w-full text-center bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold py-2.5 rounded-xl text-sm"
                >
                  Login / Register
                </Link>
              )}
            </div>
          </div>
        )}
      </header>

      {/* 3. HERO SECTION */}
      <section id="hero" className="relative bg-white pt-14 pb-20 lg:pt-20 lg:pb-28">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-10 items-center">
            {/* Left Content Column */}
            <div className="lg:col-span-7 text-left space-y-6">
              {/* Category Overline with Accent Dash */}
              <div className="flex items-center gap-2">
                <span className="w-5 h-[1.5px] bg-orange-600 inline-block rounded-full"></span>
                <span className="text-[11px] sm:text-xs font-black tracking-widest text-orange-600 uppercase">
                  PHILIPPINE COASTAL KITCHEN
                </span>
              </div>

              {/* Main Headline with Custom Bayan Accent & Swoosh Underline */}
              <h1 className="text-3xl sm:text-4xl lg:text-[42px] font-black text-slate-900 tracking-tight leading-[1.18]">
                Authentic seafood feasts,<br />
                crafted for the{' '}
                <span className="relative inline-block text-orange-600">
                  {/* Invisible placeholder maintaining exact layout stability */}
                  <span className="invisible select-none">Bayan.</span>

                  {/* Animated typing text overlay with blinking typewriter cursor */}
                  <span className="absolute left-0 top-0 text-orange-600 flex items-baseline">
                    {typedWord}
                    <span
                      className={`inline-block w-[2px] h-[0.82em] bg-orange-600 ml-0.5 align-baseline transition-opacity duration-150 ${isLineDrawn ? 'opacity-0' : 'opacity-100 animate-pulse'
                        }`}
                    />
                  </span>

                  {/* Animated bottom highlight line synchronized with the writing effect */}
                  <svg
                    className="absolute -bottom-1.5 left-0 w-full h-2.5 text-orange-500 overflow-visible pointer-events-none"
                    viewBox="0 0 160 12"
                    fill="none"
                    xmlns="http://www.w3.org/2000/svg"
                  >
                    <path
                      d="M3 8.5C45 3.5 95 3.5 157 7.5"
                      stroke="currentColor"
                      strokeWidth="3"
                      strokeLinecap="round"
                      style={{
                        strokeDasharray: 200,
                        strokeDashoffset: isLineDrawn ? 0 : 200,
                        transition: 'stroke-dashoffset 0.75s cubic-bezier(0.4, 0, 0.2, 1)',
                      }}
                    />
                  </svg>
                </span>
              </h1>

              {/* Subtitle */}
              <p className="text-sm sm:text-base text-slate-600 max-w-lg leading-relaxed font-normal">
                Indulge in authentic Filipino seafood bilao platters, wild mud crabs, and butter garlic prawns. Sourced daily from local fishports and delivered with temperature-controlled thermal care straight to your table.
              </p>

              {/* Call-to-action buttons */}
              <div className="flex flex-wrap items-center gap-3.5 pt-1">
                <button
                  onClick={handleOrderOnline}
                  className="bg-orange-600 hover:bg-orange-700 text-white font-bold text-xs sm:text-sm px-6 py-3.5 rounded-xl shadow-sm hover:shadow-md transition-all active:scale-95 cursor-pointer uppercase tracking-wider"
                >
                  {isEmployee && employeeModule ? employeeModule.shortLabel : 'Order Now'}
                </button>

                {/* Mobile View: Login Button */}
                <Link
                  to={
                    activeUser
                      ? employeeModule
                        ? employeeModule.route
                        : '/account'
                      : '/login'
                  }
                  className="lg:hidden bg-white hover:bg-orange-50 text-slate-700 hover:text-orange-600 font-bold text-xs sm:text-sm px-6 py-3.5 rounded-xl border border-slate-200 hover:border-orange-300 transition-all cursor-pointer inline-flex items-center justify-center shadow-xs"
                >
                  {activeUser ? (activeUser.role === 'customer' ? 'My Account' : (employeeModule?.shortLabel || 'Dashboard')) : 'Login'}
                </Link>

                {/* Windows / Desktop View: Our Standards */}
                <a
                  href="#standards"
                  onClick={(e) => handleNavClick(e, 'standards')}
                  className="hidden lg:inline-flex bg-white hover:bg-orange-50 text-slate-700 hover:text-orange-600 font-bold text-xs sm:text-sm px-5 py-3.5 rounded-xl border border-slate-200 hover:border-orange-300 transition-all cursor-pointer items-center justify-center"
                >
                  Our Standards
                </a>
              </div>

              {/* Quality Metrics */}
              <div className="pt-6 border-t border-slate-200 grid grid-cols-3 gap-6 max-w-lg text-left">
                <div>
                  <div className="text-sm font-black text-slate-900">4.9 / 5.0 Rating</div>
                  <span className="text-xs text-slate-500 block mt-1">15,000+ Verified Reviews</span>
                </div>
                <div>
                  <div className="text-sm font-black text-slate-900">30 to 45 Mins</div>
                  <span className="text-xs text-slate-500 block mt-1">Fast Metro Dispatch</span>
                </div>
                <div>
                  <div className="text-sm font-black text-slate-900">100% Guaranteed</div>
                  <span className="text-xs text-slate-500 block mt-1">Daily Dawn Catch</span>
                </div>
              </div>
            </div>

            {/* Right Hero Visual Column (Desktop & Large Screens only; hidden on mobile view) */}
            <div className="hidden lg:block lg:col-span-5">
              {/* The platter carries the real top of the ranking and turns through it, so the
                  "Bestseller" badge here and the shelf below always name the same dish. */}
              <Platter3DCard dishes={heroDishes} />
            </div>
          </div>
        </div>
      </section>

      {/* 4. KEY STATS BANNER */}
      <section className="bg-orange-50/40 border-t border-orange-100/70">
        {/* Stats Content */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-6 text-center">
            <div className="p-3">
              <span className="text-3xl sm:text-4xl font-black text-orange-600 block">250,000+</span>
              <span className="text-xs sm:text-sm font-bold text-slate-800 mt-1 block">Bilaos Delivered</span>
              <span className="text-[11px] text-slate-500 block">Across Metro Manila</span>
            </div>
            <div className="p-3">
              <span className="text-3xl sm:text-4xl font-black text-orange-600 block">1</span>
              <span className="text-xs sm:text-sm font-bold text-slate-800 mt-1 block">Active Flagship Branch</span>
              <span className="text-[11px] text-slate-500 block">Caloocan City, Metro Manila</span>
            </div>
            <div className="p-3">
              <span className="text-3xl sm:text-4xl font-black text-orange-600 block">50+</span>
              <span className="text-xs sm:text-sm font-bold text-slate-800 mt-1 block">Fishermen Partners</span>
              <span className="text-[11px] text-slate-500 block">Direct Coastal Sourcing</span>
            </div>
            <div className="p-3">
              <span className="text-3xl sm:text-4xl font-black text-orange-600 block">100%</span>
              <span className="text-xs sm:text-sm font-bold text-slate-800 mt-1 block">Freshness Guarantee</span>
              <span className="text-[11px] text-slate-500 block">No Frozen Warehousing</span>
            </div>
          </div>
        </div>

        {/* Bottom Full-Width Animated Marquee Bar */}
        <div className="w-full bg-orange-600 text-[#2b180c] text-xs font-semibold py-2.5 overflow-hidden whitespace-nowrap select-none border-t border-orange-500/40">
          <div className="animate-marquee flex items-center gap-8">
            <span className="flex items-center gap-3 tracking-wider uppercase">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-300 animate-pulse"></span>
              Fresh Catch Daily • Complimentary Metro Manila Delivery on Orders Above ₱3,000
            </span>
            <span className="text-orange-300">✦</span>
            <span className="flex items-center gap-3 tracking-wider uppercase">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-300 animate-pulse"></span>
              Wild Mud Crabs &amp; Plump Tiger Prawns • Sourced Dawn Daily
            </span>
            <span className="text-orange-300">✦</span>
            <span className="flex items-center gap-3 tracking-wider uppercase">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-300 animate-pulse"></span>
              Thermal Heat Packaging • Hot &amp; Ready Direct to Door
            </span>
            <span className="text-orange-300">✦</span>
            <span className="flex items-center gap-3 tracking-wider uppercase">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-300 animate-pulse"></span>
              Fresh Catch Daily • Complimentary Metro Manila Delivery on Orders Above ₱3,000
            </span>
            <span className="text-orange-300">✦</span>
            <span className="flex items-center gap-3 tracking-wider uppercase">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-300 animate-pulse"></span>
              Wild Mud Crabs &amp; Plump Tiger Prawns • Sourced Dawn Daily
            </span>
            <span className="text-orange-300">✦</span>
            <span className="flex items-center gap-3 tracking-wider uppercase">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-300 animate-pulse"></span>
              Thermal Heat Packaging • Hot &amp; Ready Direct to Door
            </span>
            <span className="text-orange-300">✦</span>
          </div>
        </div>
      </section>

      {/* 5. THE SEAFOOD CHRONICLE — editorial spread, one signature plate at a time */}
      <section
        id="featured"
        className="py-20 sm:py-24 bg-white border-t border-slate-200"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl mb-10 sm:mb-14">
            <h2 className="text-4xl sm:text-5xl lg:text-6xl font-black text-slate-900 tracking-[-0.035em] leading-[0.95] text-balance">
              The Seafood Chronicle
            </h2>
            <p className="mt-5 text-base sm:text-lg text-slate-600 leading-relaxed">
              Our most-ordered dishes, ranked by how often guests actually order them — not by what
              we would like to sell. Photographed as they leave the kitchen, dawn-sourced and boiled
              to order.
            </p>
          </div>

          {/* Hovering the spread or its strip holds the current plate; the rest of the section is
              just page, and resting a cursor there should not stop the rotation. */}
          <div
            onMouseEnter={() => setIsSlidePaused(true)}
            onMouseLeave={() => setIsSlidePaused(false)}
          >
          {magazineItems.length > 0 && (() => {
            const current = magazineItems[currentSlide] || magazineItems[0];
            return (
              <div
                onTouchStart={handleTouchStart}
                onTouchEnd={handleTouchEnd}
                className="overflow-hidden rounded-[28px] bg-[#0d1520] shadow-[0_44px_90px_-40px_rgba(15,23,42,0.55)] ring-1 ring-slate-900/10"
              >
                {/* How long this plate stays on screen */}
                <div className="h-[3px] w-full bg-white/10">
                  <div
                    key={currentSlide}
                    data-paused={isSlidePaused}
                    className="sfz-spread-timer h-full w-full bg-orange-500"
                  />
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-[1.12fr_1fr]">
                  {/* The plate. Source photography is small (roughly 300px), so the
                      sharp copy is never upscaled past its own resolution; a blurred,
                      over-scaled copy of the same frame supplies the ground colour. */}
                  <div className="relative min-h-[320px] sm:min-h-[400px] lg:min-h-[520px] overflow-hidden bg-[#0d1520]">
                    <ProductImage
                      key={`ambient-${current.id}`}
                      src={current.image}
                      fallbackSrc={current.bundledImage}
                      alt=""
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 h-full w-full scale-125 object-cover opacity-50 blur-3xl saturate-150 select-none"
                    />
                    <div className="pointer-events-none absolute inset-0 bg-[#0d1520]/40" />

                    <div className="relative z-10 flex h-full items-center justify-center p-7 sm:p-9 lg:p-10">
                      <ProductImage
                        key={current.id}
                        src={current.image}
                        fallbackSrc={current.bundledImage}
                        alt={current.name}
                        className="sfz-spread-photo max-h-[250px] sm:max-h-[320px] lg:max-h-[400px] w-full max-w-[460px] rounded-2xl object-contain shadow-[0_34px_64px_-22px_rgba(0,0,0,0.8)] select-none"
                      />
                    </div>

                    {/* Scrim keeps the tag legible over a bright photograph */}
                    <div className="pointer-events-none absolute inset-x-0 top-0 z-10 h-28 bg-gradient-to-b from-[#0d1520]/70 to-transparent" />

                    <span className="absolute left-5 top-5 z-20 rounded-full bg-white/95 px-3.5 py-1.5 text-[11px] font-black uppercase tracking-[0.14em] text-[#9a3412] shadow-lg shadow-slate-950/25">
                      {current.badge}
                    </span>

                    <button
                      onClick={prevSlide}
                      aria-label="Previous plate"
                      className="absolute left-4 top-1/2 z-30 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-slate-900 shadow-lg shadow-slate-950/25 transition-all hover:bg-white active:scale-90 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0d1520]"
                    >
                      <svg className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
                      </svg>
                    </button>

                    <button
                      onClick={nextSlide}
                      aria-label="Next plate"
                      className="absolute right-4 top-1/2 z-30 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-slate-900 shadow-lg shadow-slate-950/25 transition-all hover:bg-white active:scale-90 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0d1520]"
                    >
                      <svg className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                      </svg>
                    </button>
                  </div>

                  {/* The write-up */}
                  <div className="flex flex-col justify-between p-7 sm:p-10 lg:p-12">
                    <div key={current.id} className="sfz-spread-copy">
                      <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-orange-400">
                        {current.category}
                      </p>

                      <div className="mt-3">
                        <h3 className="text-[2rem] sm:text-[2.6rem] lg:text-[2.9rem] font-black leading-[0.98] tracking-[-0.035em] text-white text-balance">
                          {current.name}
                        </h3>
                        {current.subheading && (
                          <p className="mt-2.5 text-base sm:text-lg font-medium leading-snug text-orange-200/90">
                            {current.subheading}
                          </p>
                        )}
                      </div>

                      <p className="mt-6 text-sm sm:text-[15px] leading-relaxed text-slate-300">
                        {current.tastingNotes}
                      </p>

                      {/* Only the rows we can actually answer for this dish. A plate we have not
                          written up still earns its slide on order count alone. */}
                      <dl className="mt-7 border-t border-white/10 text-sm [&>div:last-child]:border-b-0">
                        {current.orderCount > 0 && (
                          <div className="flex flex-col gap-1 border-b border-white/10 py-3 sm:flex-row sm:items-baseline sm:justify-between sm:gap-6">
                            <dt className="shrink-0 text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">Ordered</dt>
                            <dd className="font-semibold text-white tabular-nums sm:text-right">
                              {current.orderCount.toLocaleString()} {current.orderCount === 1 ? 'time' : 'times'}
                              <span className="text-slate-400"> · {current.unitsSold.toLocaleString()} served</span>
                            </dd>
                          </div>
                        )}
                        {current.serves && (
                          <div className="flex flex-col gap-1 border-b border-white/10 py-3 sm:flex-row sm:items-baseline sm:justify-between sm:gap-6">
                            <dt className="shrink-0 text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">Serves</dt>
                            <dd className="font-semibold text-white sm:text-right">{current.serves}</dd>
                          </div>
                        )}
                        {current.flavorProfile && (
                          <div className="flex flex-col gap-1 border-b border-white/10 py-3 sm:flex-row sm:items-baseline sm:justify-between sm:gap-6">
                            <dt className="shrink-0 text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">Flavor</dt>
                            <dd className="font-semibold text-white sm:text-right">{current.flavorProfile}</dd>
                          </div>
                        )}
                        {current.highlights && current.highlights.length > 0 && (
                          <div className="flex flex-col gap-1 border-b border-white/10 py-3 sm:flex-row sm:items-baseline sm:justify-between sm:gap-6">
                            <dt className="shrink-0 text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">Highlights</dt>
                            <dd className="font-medium leading-relaxed text-slate-300 sm:text-right">
                              {current.highlights.join(' · ')}
                            </dd>
                          </div>
                        )}
                      </dl>
                    </div>

                    <div className="mt-9 flex flex-wrap items-end justify-between gap-5 border-t border-white/10 pt-7">
                      <div>
                        <p className="text-4xl sm:text-5xl font-black tracking-[-0.03em] text-white tabular-nums">
                          ₱{current.effectivePrice.toLocaleString()}
                        </p>
                        <p className="mt-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400">
                          Dawn catch · Steamed piping hot
                        </p>
                      </div>

                      <button
                        onClick={() => handleFeaturedOrder(current)}
                        className="group inline-flex items-center gap-2.5 rounded-full bg-orange-500 px-7 py-4 text-sm font-bold uppercase tracking-[0.1em] text-white shadow-lg shadow-orange-900/40 transition-all hover:bg-orange-400 active:scale-95 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-300 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0d1520]"
                      >
                        <span>Order this dish</span>
                        <svg className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M14 5l7 7m0 0l-7 7m7-7H3" />
                        </svg>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Jump to any plate */}
          <div className="mt-6 grid grid-cols-3 gap-2.5 sm:gap-3 lg:grid-cols-6">
            {magazineItems.map((item, idx) => {
              const isActive = currentSlide === idx;
              return (
                <button
                  key={item.id}
                  onClick={() => goToSlide(idx)}
                  aria-label={`Show ${item.name}`}
                  aria-current={isActive ? 'true' : undefined}
                  className={`group relative overflow-hidden rounded-2xl text-left transition-all duration-300 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 focus-visible:ring-offset-2 ${
                    isActive ? 'ring-2 ring-orange-500' : 'ring-1 ring-slate-200 hover:ring-slate-300'
                  }`}
                >
                  <div className="aspect-[4/3] w-full overflow-hidden bg-slate-100">
                    <ProductImage
                      src={item.image}
                      fallbackSrc={item.bundledImage}
                      alt=""
                      className={`h-full w-full object-cover transition-all duration-500 ${
                        isActive ? 'scale-105' : 'grayscale-[0.35] group-hover:grayscale-0 group-hover:scale-105'
                      }`}
                    />
                  </div>
                  {/* Standing across the whole food menu, so the strip reads as a ranking and not
                      merely as a row of pictures. */}
                  {item.orderCount > 0 && (
                    <span className="absolute left-2 top-2 z-10 rounded-full bg-slate-900/85 px-2 py-0.5 text-[10px] font-black tabular-nums text-white shadow-sm">
                      #{item.rank}
                    </span>
                  )}
                  <div className="bg-white px-3 py-2.5">
                    <p className="truncate text-xs font-bold text-slate-900">{item.name}</p>
                    <p className={`mt-0.5 text-xs font-black tabular-nums ${isActive ? 'text-orange-600' : 'text-slate-500'}`}>
                      ₱{item.effectivePrice.toLocaleString()}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
          </div>
        </div>
      </section>

      {/* 6. OUR STANDARD (Numbered Pillar Cards) */}
      <section id="standards" className="py-20 bg-slate-50 border-t border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto mb-14">
            <span className="text-xs font-bold uppercase tracking-widest text-orange-700 bg-orange-100 px-3.5 py-1.5 rounded-full inline-block mb-3">
              Quality Commitment
            </span>
            <h2 className="text-3xl sm:text-4xl font-black text-slate-900 tracking-tight">
              The Seafudz Quality Standard
            </h2>
            <p className="text-sm sm:text-base text-slate-600 mt-3 leading-relaxed">
              From our coastal supply partners to your dining table, we maintain absolute freshness and consistency.
            </p>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-6 text-left">
            <div className="bg-white p-4 sm:p-7 rounded-xl sm:rounded-2xl border border-slate-200 shadow-xs flex flex-col justify-between">
              <div>
                <span className="text-[10px] sm:text-xs font-extrabold text-orange-600 uppercase tracking-widest font-mono block mb-1.5 sm:mb-3">
                  Standard 01
                </span>
                <h3 className="text-sm sm:text-base font-bold text-slate-900 mb-1.5 sm:mb-2 leading-tight">Daily Dawn Harvest</h3>
                <p className="text-[11px] sm:text-sm text-slate-600 leading-relaxed">
                  Directly gathered from local coastal fishports at dawn. No aged frozen inventory is ever used in our platters.
                </p>
              </div>
            </div>

            <div className="bg-white p-4 sm:p-7 rounded-xl sm:rounded-2xl border border-slate-200 shadow-xs flex flex-col justify-between">
              <div>
                <span className="text-[10px] sm:text-xs font-extrabold text-orange-600 uppercase tracking-widest font-mono block mb-1.5 sm:mb-3">
                  Standard 02
                </span>
                <h3 className="text-sm sm:text-base font-bold text-slate-900 mb-1.5 sm:mb-2 leading-tight">Insulated Heat Delivery</h3>
                <p className="text-[11px] sm:text-sm text-slate-600 leading-relaxed">
                  Transported in thermal heat-retention packaging so every Cajun boil arrives sizzling and ready to feast.
                </p>
              </div>
            </div>

            <div className="bg-white p-4 sm:p-7 rounded-xl sm:rounded-2xl border border-slate-200 shadow-xs flex flex-col justify-between">
              <div>
                <span className="text-[10px] sm:text-xs font-extrabold text-orange-600 uppercase tracking-widest font-mono block mb-1.5 sm:mb-3">
                  Standard 03
                </span>
                <h3 className="text-sm sm:text-base font-bold text-slate-900 mb-1.5 sm:mb-2 leading-tight">Scratch-Made Sauces</h3>
                <p className="text-[11px] sm:text-sm text-slate-600 leading-relaxed">
                  Cooked with natural dairy butter, fresh native garlic, and custom spice blends with selectable heat intensities.
                </p>
              </div>
            </div>

            <div className="bg-white p-4 sm:p-7 rounded-xl sm:rounded-2xl border border-slate-200 shadow-xs flex flex-col justify-between">
              <div>
                <span className="text-[10px] sm:text-xs font-extrabold text-orange-600 uppercase tracking-widest font-mono block mb-1.5 sm:mb-3">
                  Standard 04
                </span>
                <h3 className="text-sm sm:text-base font-bold text-slate-900 mb-1.5 sm:mb-2 leading-tight">Bayanihan Portions</h3>
                <p className="text-[11px] sm:text-sm text-slate-600 leading-relaxed">
                  Substantial family-scale platters designed for gatherings, celebrations, and memorable group feasts.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 7. OUR STORY & MILESTONES */}
      <section id="our-story" className="py-20 bg-white border-t border-slate-100">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
            {/* Story Text */}
            <div className="lg:col-span-6 space-y-6 text-left">
              <span className="text-xs font-bold uppercase tracking-widest text-orange-700 bg-orange-100 px-3.5 py-1.5 rounded-full inline-block">
                Our Story & Mission
              </span>

              <h2 className="text-3xl sm:text-4xl font-black text-slate-900 tracking-tight leading-tight">
                From a Street Stall to Our <br />
                <span className="text-orange-600">Caloocan City Flagship</span>
              </h2>

              <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
                Founded with a dedication to authentic Filipino seafood cooking, Seafudz Ng Bayan started as a modest neighborhood venture. Encouraged by customer support for our garlic butter and Cajun platters, we grew into a trusted seafood destination.
              </p>

              <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
                By purchasing directly from local coastal fishermen every day, we provide reliable earnings for fishing communities while bringing genuine ocean sweetness straight to your household.
              </p>

              <div className="pt-2 flex flex-col sm:flex-row gap-4">
                <div className="p-4 rounded-xl bg-orange-50 border border-orange-200 flex-1">
                  <span className="text-2xl font-black text-orange-600 block">50+</span>
                  <span className="text-xs font-bold text-slate-700 block mt-1">Fishermen Families Supported</span>
                </div>
                <div className="p-4 rounded-xl bg-orange-50 border border-orange-200 flex-1">
                  <span className="text-2xl font-black text-orange-600 block">15+</span>
                  <span className="text-xs font-bold text-slate-700 block mt-1">Original Sauce Formulations</span>
                </div>
              </div>
            </div>

            {/* Timeline Cards */}
            <div className="lg:col-span-6 space-y-4 text-left">
              <div className="p-5 rounded-2xl border border-slate-200 bg-white">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs font-bold text-orange-600 font-mono">2021 • Foundation</span>
                  <span className="text-[10px] font-bold bg-slate-100 text-slate-600 px-2 py-0.5 rounded-md">Phase 01</span>
                </div>
                <h4 className="text-sm font-bold text-slate-900">First Street Stall in Manila</h4>
                <p className="text-xs text-slate-500 mt-1">
                  Started offering freshly simmered Cajun shrimp boils with a single proprietary sauce recipe.
                </p>
              </div>

              <div className="p-5 rounded-2xl border border-slate-200 bg-white">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs font-bold text-orange-600 font-mono">2022 • The Bilao Concept</span>
                  <span className="text-[10px] font-bold bg-slate-100 text-slate-600 px-2 py-0.5 rounded-md">Phase 02</span>
                </div>
                <h4 className="text-sm font-bold text-slate-900">Launch of Family Bilao Platters</h4>
                <p className="text-xs text-slate-500 mt-1">
                  Introduced generous family bilao platters and expanded our kitchen facilities.
                </p>
              </div>

              <div className="p-5 rounded-2xl border border-slate-200 bg-white">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs font-bold text-orange-600 font-mono">2024 • Operations Tech</span>
                  <span className="text-[10px] font-bold bg-slate-100 text-slate-600 px-2 py-0.5 rounded-md">Phase 03</span>
                </div>
                <h4 className="text-sm font-bold text-slate-900">Online Storefront & Kitchen Dispatch</h4>
                <p className="text-xs text-slate-500 mt-1">
                  Implemented live kitchen queue coordination and express thermal delivery across the metro.
                </p>
              </div>

              <div className="p-5 rounded-2xl border border-orange-300 bg-orange-50/40">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs font-bold text-orange-600 font-mono">Present Day</span>
                  <span className="text-[10px] font-bold bg-orange-600 text-[#2b180c] px-2 py-0.5 rounded-md">Active</span>
                </div>
                <h4 className="text-sm font-bold text-slate-900">Caloocan Flagship Hub</h4>
                <p className="text-xs text-slate-600 mt-1">
                  Serving thousands of seafood customers weekly from our primary Caloocan hub.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 8. BRANCH LOCATIONS */}
      <section id="branches" className="py-20 bg-slate-50 border-t border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto mb-14">
            <span className="text-xs font-bold uppercase tracking-widest text-orange-700 bg-orange-100 px-3.5 py-1.5 rounded-full inline-block mb-3">
              Location & Operations
            </span>
            <h2 className="text-3xl sm:text-4xl font-black text-slate-900 tracking-tight">
              Our Active Branch Location
            </h2>
            <p className="text-sm sm:text-base text-slate-600 mt-3 leading-relaxed">
              Visit our active flagship branch in Caloocan City for dine-in, takeout, or place orders for Metro Manila delivery.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-8 text-left max-w-4xl mx-auto">
            {/* Active Caloocan Branch */}
            <div className="bg-white p-8 rounded-2xl border-2 border-orange-400 shadow-md">
              <div className="flex items-center justify-between mb-4">
                <span className="text-xs font-bold text-orange-700 bg-orange-100 px-3 py-1 rounded-md uppercase tracking-wider">
                  Active Flagship Branch
                </span>
                <span className="text-xs font-bold text-emerald-700">Open Daily</span>
              </div>
              <h3 className="text-xl font-extrabold text-slate-900">Caloocan City Main Branch</h3>
              <p className="text-xs sm:text-sm text-slate-600 mt-1.5">
                Caloocan City, Metro Manila, Philippines
              </p>

              <div className="mt-6 pt-5 border-t border-slate-100 space-y-3 text-xs sm:text-sm text-slate-600">
                <div>
                  <span className="font-bold text-slate-800">Operating Hours:</span> 24/7 Daily
                </div>
                <div>
                  <span className="font-bold text-slate-800">Hotline:</span> (02) 8888-SEAFOOD / (02) 8888-7323
                </div>
                <div>
                  <span className="font-bold text-slate-800">Available Services:</span> Dine-in, Fast Takeout, Express Online Delivery
                </div>
              </div>
            </div>

            {/* Delivery Coverage Info Card */}
            <div className="bg-white p-8 rounded-2xl border border-slate-200 shadow-xs flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-4">
                  <span className="text-xs font-bold text-slate-700 bg-slate-100 px-3 py-1 rounded-md uppercase tracking-wider">
                    Service Reach
                  </span>
                  <span className="text-xs font-bold text-orange-600">Insulated Delivery</span>
                </div>
                <h3 className="text-xl font-extrabold text-slate-900">Metro Manila Coverage</h3>
                <p className="text-xs sm:text-sm text-slate-600 mt-1.5 leading-relaxed">
                  Our Caloocan central kitchen dispatches orders across Metro Manila using thermal insulated carriers to maintain food temperature.
                </p>

                <div className="mt-6 pt-5 border-t border-slate-100 space-y-2 text-xs sm:text-sm text-slate-600">
                  <div>Average Delivery Window: 30 to 45 minutes</div>
                  <div>Complimentary Delivery: Orders above ₱3,000</div>
                  <div>Additional branch locations: In planning phase</div>
                </div>
              </div>

              <div className="mt-6 pt-4">
                <button
                  onClick={handleOrderOnline}
                  className="block w-full text-center bg-orange-600 hover:bg-orange-700 text-white font-bold text-xs sm:text-sm py-3 rounded-xl transition-colors cursor-pointer"
                >
                  Order From Caloocan Branch
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 9. FREQUENTLY ASKED QUESTIONS */}
      <section id="faqs" className="py-20 bg-white border-t border-slate-100">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <span className="text-xs font-bold uppercase tracking-widest text-orange-700 bg-orange-100 px-3.5 py-1.5 rounded-full inline-block mb-3">
              Help & Answers
            </span>
            <h2 className="text-3xl sm:text-4xl font-black text-slate-900 tracking-tight">
              Frequently Asked Questions
            </h2>
            <p className="text-sm sm:text-base text-slate-600 mt-3 leading-relaxed">
              Key details regarding dispatch timing, customization, payments, and event catering.
            </p>
          </div>

          <div className="space-y-3 text-left">
            {FAQ_LIST.map((faq, index) => {
              const isOpen = openFaqIndex === index;
              return (
                <div
                  key={index}
                  className={`border rounded-xl overflow-hidden transition-all duration-300 ${
                    isOpen
                      ? 'border-orange-200 bg-orange-50/10 shadow-sm'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <button
                    onClick={() => toggleFaq(index)}
                    aria-expanded={isOpen}
                    className="w-full flex items-center justify-between p-5 text-left bg-transparent hover:bg-orange-50/30 transition-colors cursor-pointer"
                  >
                    <span className="text-sm sm:text-base font-bold text-slate-900 pr-4">
                      {faq.q}
                    </span>
                    <span
                      className={`text-xs font-bold font-mono shrink-0 transition-all duration-300 px-2.5 py-1 rounded-full ${
                        isOpen
                          ? 'text-orange-700 bg-orange-100'
                          : 'text-orange-600 bg-orange-50/80 hover:bg-orange-100'
                      }`}
                    >
                      {isOpen ? 'Close' : 'Details'}
                    </span>
                  </button>

                  <div
                    className={`grid transition-all duration-300 ease-in-out ${
                      isOpen
                        ? 'grid-rows-[1fr] opacity-100'
                        : 'grid-rows-[0fr] opacity-0 pointer-events-none'
                    }`}
                  >
                    <div className="overflow-hidden">
                      <div className="px-5 pb-5 pt-1 text-xs sm:text-sm text-slate-600 leading-relaxed border-t border-slate-100/80">
                        {faq.a}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 10. CALL TO ACTION BANNER */}
      <section className="py-20 bg-white border-t border-slate-100">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="rounded-2xl bg-slate-50 text-slate-900 p-8 sm:p-10 lg:p-12 border border-slate-200/80">
            <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-8">
              <div className="max-w-xl">
                <h2 className="text-3xl sm:text-4xl font-medium tracking-[-0.02em] leading-[1.15] text-slate-900">
                  Order direct from the Caloocan kitchen
                </h2>
                <p className="mt-3 text-sm sm:text-base font-normal text-slate-600 leading-relaxed">
                  Every bilao and boil is cooked to order, then sealed in thermal carriers so it
                  reaches you at serving temperature.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3 shrink-0">
                <button
                  onClick={handleOrderOnline}
                  className="h-11 px-5 rounded-[10px] bg-orange-600 hover:bg-orange-700 text-white font-medium text-sm sm:text-[15px] shadow-[0_1px_2px_rgba(0,0,0,0.05)] transition-[background-color,transform] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.98] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-600 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-50"
                >
                  {isEmployee && employeeModule ? `Go to ${employeeModule.shortLabel}` : 'Order now'}
                </button>
                <a
                  href="tel:0288887323"
                  className="h-11 px-5 rounded-[10px] bg-white hover:bg-orange-50/50 border border-slate-200 hover:border-orange-300 text-slate-700 hover:text-orange-600 font-medium text-sm sm:text-[15px] shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition-[background-color,border-color,color,transform] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.98] inline-flex items-center justify-center tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-50"
                >
                  (02) 8888-7323
                </a>
              </div>
            </div>

            <dl className="mt-8 pt-6 border-t border-slate-200/80 grid grid-cols-1 sm:grid-cols-3 gap-6">
              <div>
                <dt className="text-xs font-normal text-slate-500 leading-4">Kitchen hours</dt>
                <dd className="mt-1 text-sm font-medium text-slate-900 leading-5 inline-flex items-center gap-2 tabular-nums">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 shrink-0" aria-hidden="true" />
                  <span>Open 24/7, daily</span>
                </dd>
              </div>
              <div>
                <dt className="text-xs font-normal text-slate-500 leading-4">Delivery window</dt>
                <dd className="mt-1 text-sm font-medium text-slate-900 leading-5 tabular-nums">30 to 45 minutes, Metro Manila</dd>
              </div>
              <div>
                <dt className="text-xs font-normal text-slate-500 leading-4">Free delivery</dt>
                <dd className="mt-1 text-sm font-medium text-slate-900 leading-5 tabular-nums">On orders above ₱3,000</dd>
              </div>
            </dl>
          </div>
        </div>
      </section>

      {/* 11. FOOTER */}
      <Footer />

      {/* 12. FLOATING SCROLL TO TOP BUTTON (RIGHTMOST BOTTOM) */}
      <button
        onClick={scrollToTop}
        aria-label="Scroll back to top"
        className={`fixed bottom-6 right-6 z-40 p-3.5 sm:p-4 rounded-2xl bg-[#FF6900] text-white shadow-lg shadow-orange-500/30 border border-white/25 hover:bg-[#a82c00] hover:shadow-orange-500/50 hover:scale-110 active:scale-95 transition-all duration-300 cursor-pointer flex items-center justify-center group ${showScrollTop
          ? 'opacity-100 translate-y-0 pointer-events-auto'
          : 'opacity-0 translate-y-6 pointer-events-none'
          }`}
      >
        <svg
          className="w-5 h-5 text-white transition-transform duration-200 group-hover:-translate-y-0.5"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="2.5"
            d="M5 10l7-7m0 0l7 7m-7-7v18"
          />
        </svg>
      </button>
    </div>
  );
};

export default LandingPage;
