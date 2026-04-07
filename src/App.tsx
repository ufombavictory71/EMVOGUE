import { useState, useEffect, useMemo, useCallback } from 'react';
import { 
  collection, 
  onSnapshot, 
  addDoc, 
  updateDoc, 
  deleteDoc, 
  doc, 
  query, 
  where,
  orderBy, 
  serverTimestamp,
  getDoc,
  setDoc,
  increment,
  getDocs
} from 'firebase/firestore';
import { 
  signInWithPopup, 
  GoogleAuthProvider, 
  onAuthStateChanged, 
  signOut,
  User as FirebaseUser
} from 'firebase/auth';
import { 
  ref, 
  uploadBytesResumable, 
  getDownloadURL 
} from 'firebase/storage';
import { db, auth, storage } from './firebase';
import { Product, Review, WishlistItem, Order, DiscountCode } from './types';
import { cn } from './lib/utils';
import { 
  Plus, 
  Edit2, 
  Trash2, 
  LogOut, 
  ChevronLeft, 
  ChevronRight, 
  Menu, 
  X,
  Instagram,
  Twitter,
  Facebook,
  MessageCircle,
  ShoppingBag,
  Search,
  ShoppingCart,
  Minus,
  ArrowRight,
  Star,
  Check,
  AlertCircle,
  Heart,
  Globe
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { createContext, useContext } from 'react';

const WHATSAPP_LINK = "https://wa.me/message/QPQQGAUDYFSHK1";
const CATEGORIES = ["T-shirts", "Baggy jeans", "Joggers", "Shorts", "Watches", "Belts"] as const;

// Currency Context
interface CurrencyContextType {
  currency: string;
  rates: Record<string, number>;
  formatPrice: (price: number) => string;
  setCurrency: (c: string) => void;
}

const CurrencyContext = createContext<CurrencyContextType | null>(null);

const useCurrency = () => {
  const context = useContext(CurrencyContext);
  if (!context) throw new Error('useCurrency must be used within a CurrencyProvider');
  return context;
};

export default function App() {
  const [products, setProducts] = useState<Product[]>([]);
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [view, setView] = useState<'store' | 'admin' | 'wishlist' | 'orders'>('store');
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [cart, setCart] = useState<{ product: Product; quantity: number }[]>([]);
  const [wishlist, setWishlist] = useState<WishlistItem[]>([]);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);

  // Currency State
  const [currency, setCurrency] = useState('NGN');
  const [rates, setRates] = useState<Record<string, number>>({ NGN: 1 });

  useEffect(() => {
    // Detect location and set currency
    const detectCurrency = async () => {
      try {
        const res = await fetch('https://ipapi.co/json/');
        if (!res.ok) throw new Error('Network response was not ok');
        const data = await res.json();
        if (data.currency) {
          setCurrency(data.currency);
        }
      } catch (error) {
        console.warn("Currency detection failed, using default NGN", error);
        setCurrency('NGN');
      }
    };

    // Fetch exchange rates (Base: NGN)
    const fetchRates = async () => {
      const usdToNgn = 1600; // Approximate fallback for NGN
      const fallbackRates: Record<string, number> = {
        NGN: 1,
        USD: 1 / usdToNgn,
        EUR: 0.92 / usdToNgn,
        GBP: 0.79 / usdToNgn,
        CAD: 1.35 / usdToNgn,
        AUD: 1.52 / usdToNgn,
        JPY: 150 / usdToNgn
      };

      try {
        const res = await fetch('https://api.frankfurter.app/latest?from=USD');
        if (!res.ok) throw new Error('Network response was not ok');
        const data = await res.json();
        
        // Calculate rates relative to NGN
        const ngnRates: Record<string, number> = { NGN: 1 };
        Object.entries(data.rates).forEach(([curr, rate]) => {
          ngnRates[curr] = (Number(rate) / usdToNgn);
        });
        // Add USD specifically
        ngnRates['USD'] = 1 / usdToNgn;
        
        setRates(ngnRates);
      } catch (error) {
        console.warn("Rates fetch failed, using fallback rates", error);
        setRates(fallbackRates);
      }
    };

    detectCurrency();
    fetchRates();
  }, []);

  const formatPrice = useCallback((priceNgn: number) => {
    const rate = rates[currency] || 1;
    const converted = priceNgn * rate;
    
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency: currency,
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(converted);
  }, [currency, rates]);

  useEffect(() => {
    const unsubscribeAuth = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      if (u) {
        // Check Firestore for user profile/role
        const userRef = doc(db, 'users', u.uid);
        const userSnap = await getDoc(userRef);
        
        if (userSnap.exists()) {
          setIsAdmin(userSnap.data().role === 'admin');
        } else {
          // Create default user profile
          const defaultRole = u.email === "oldcoinbuyer432@gmail.com" ? 'admin' : 'user';
          await setDoc(userRef, {
            email: u.email,
            role: defaultRole,
            createdAt: serverTimestamp()
          });
          setIsAdmin(defaultRole === 'admin');
        }
      } else {
        setIsAdmin(false);
      }
      setLoading(false);
    });

    const q = query(collection(db, 'products'), orderBy('createdAt', 'desc'));
    const unsubscribeProducts = onSnapshot(q, (snapshot) => {
      const prods = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as Product[];
      setProducts(prods);
    }, (error) => {
      console.error("Firestore error:", error);
    });

    return () => {
      unsubscribeAuth();
      unsubscribeProducts();
    };
  }, []);

  useEffect(() => {
    if (!user) {
      setWishlist([]);
      return;
    }

    const q = query(collection(db, 'wishlists'), where('userId', '==', user.uid));
    const unsubscribeWishlist = onSnapshot(q, (snapshot) => {
      const items = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as WishlistItem[];
      setWishlist(items);
    });

    return () => unsubscribeWishlist();
  }, [user]);

  const toggleWishlist = async (productId: string) => {
    if (!user) {
      alert("Please sign in to save items to your wishlist.");
      return;
    }

    const existingItem = wishlist.find(item => item.productId === productId);
    if (existingItem) {
      await deleteDoc(doc(db, 'wishlists', existingItem.id));
    } else {
      await addDoc(collection(db, 'wishlists'), {
        userId: user.uid,
        productId,
        createdAt: serverTimestamp()
      });
    }
  };

  const addToCart = (product: Product) => {
    setCart(prev => {
      const existing = prev.find(item => item.product.id === product.id);
      if (existing) {
        return prev.map(item => 
          item.product.id === product.id 
            ? { ...item, quantity: item.quantity + 1 } 
            : item
        );
      }
      return [...prev, { product, quantity: 1 }];
    });
    setIsCartOpen(true);
  };

  const removeFromCart = (productId: string) => {
    setCart(prev => prev.filter(item => item.product.id !== productId));
  };

  const clearCart = () => {
    setCart([]);
  };

  const updateQuantity = (productId: string, delta: number) => {
    setCart(prev => prev.map(item => {
      if (item.product.id === productId) {
        const newQty = Math.max(1, item.quantity + delta);
        return { ...item, quantity: newQty };
      }
      return item;
    }));
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-black flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-white"></div>
      </div>
    );
  }

  return (
    <CurrencyContext.Provider value={{ currency, rates, formatPrice, setCurrency }}>
      <div className="min-h-screen bg-black text-white font-sans selection:bg-white selection:text-black">
        <Navbar 
          view={view} 
          setView={setView} 
          user={user} 
          isAdmin={isAdmin} 
          searchQuery={searchQuery}
          setSearchQuery={setSearchQuery}
          cartCount={cart.reduce((acc, item) => acc + item.quantity, 0)}
          onCartClick={() => setIsCartOpen(true)}
          wishlistCount={wishlist.length}
        />
        
        <main>
          {view === 'store' ? (
            <StoreView 
              products={products} 
              searchQuery={searchQuery} 
              onAddToCart={addToCart} 
              onViewDetails={setSelectedProduct}
              wishlist={wishlist}
              onToggleWishlist={toggleWishlist}
            />
          ) : view === 'admin' ? (
            <AdminView products={products} user={user} isAdmin={isAdmin} />
          ) : view === 'wishlist' ? (
            <WishlistView 
              products={products} 
              wishlist={wishlist} 
              onAddToCart={addToCart} 
              onViewDetails={setSelectedProduct}
              onToggleWishlist={toggleWishlist}
            />
          ) : (
            <OrderHistoryView user={user} />
          )}
        </main>

        <AnimatePresence>
          {selectedProduct && (
            <ProductDetailModal 
              product={selectedProduct} 
              onClose={() => setSelectedProduct(null)} 
              onAddToCart={addToCart}
              isWishlisted={wishlist.some(item => item.productId === selectedProduct.id)}
              onToggleWishlist={() => toggleWishlist(selectedProduct.id)}
            />
          )}
        </AnimatePresence>

        <WhatsAppWidget />

        <CartDrawer 
          isOpen={isCartOpen} 
          onClose={() => setIsCartOpen(false)} 
          cart={cart}
          updateQuantity={updateQuantity}
          removeFromCart={removeFromCart}
          user={user}
          clearCart={clearCart}
        />

        <Footer />
      </div>
    </CurrencyContext.Provider>
  );
}

function Navbar({ 
  view, 
  setView, 
  user, 
  isAdmin, 
  searchQuery, 
  setSearchQuery,
  cartCount,
  onCartClick,
  wishlistCount
}: { 
  view: 'store' | 'admin' | 'wishlist' | 'orders', 
  setView: (v: 'store' | 'admin' | 'wishlist' | 'orders') => void,
  user: FirebaseUser | null,
  isAdmin: boolean,
  searchQuery: string,
  setSearchQuery: (q: string) => void,
  cartCount: number,
  onCartClick: () => void,
  wishlistCount: number
}) {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isSearchVisible, setIsSearchVisible] = useState(false);
  const [logoClicks, setLogoClicks] = useState(0);
  const { currency, rates } = useCurrency();

  const handleLogin = async () => {
    const provider = new GoogleAuthProvider();
    try {
      await signInWithPopup(auth, provider);
    } catch (error) {
      console.error("Login failed", error);
    }
  };

  const handleLogoClick = () => {
    if (user) {
      setView('store');
      return;
    }
    const newClicks = logoClicks + 1;
    setLogoClicks(newClicks);
    if (newClicks >= 5) {
      handleLogin();
      setLogoClicks(0);
    }
  };

  const handleLogout = () => signOut(auth);

  return (
    <nav className="sticky top-0 z-50 bg-black/80 backdrop-blur-md border-b border-white/10" role="navigation" aria-label="Main Navigation">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between h-16 items-center gap-4">
          <div className="flex items-center gap-8 shrink-0">
            <h1 
              className="text-2xl font-bold tracking-tighter cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-white rounded-lg px-2"
              onClick={handleLogoClick}
              tabIndex={0}
              role="button"
              aria-label="EMVOGUE Home"
              onKeyDown={(e) => e.key === 'Enter' && handleLogoClick()}
            >
              EMVOGUE
            </h1>
            <div className="hidden lg:flex gap-6 text-sm font-medium text-gray-400">
              <button 
                onClick={() => setView('store')}
                className={cn("hover:text-white transition-colors", view === 'store' && "text-white")}
              >
                Store
              </button>
              {user && (
                <button 
                  onClick={() => setView('wishlist')}
                  className={cn("hover:text-white transition-colors flex items-center gap-2", view === 'wishlist' && "text-white")}
                >
                  Wishlist
                  {wishlistCount > 0 && (
                    <span className="bg-white text-black text-[10px] font-bold px-1.5 py-0.5 rounded-full">
                      {wishlistCount}
                    </span>
                  )}
                </button>
              )}
            </div>
          </div>

          {/* Search Bar */}
          <div className="flex-1 max-w-md hidden md:block" role="search">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" aria-hidden="true" />
              <input 
                type="text"
                placeholder="Search products..."
                aria-label="Search products"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-white/5 border border-white/10 rounded-full py-2 pl-10 pr-4 text-sm focus:outline-none focus:border-white/30 focus-visible:ring-2 focus-visible:ring-white transition-colors"
              />
            </div>
          </div>

          <div className="flex items-center gap-2 md:gap-4 shrink-0">
            <button 
              onClick={() => setIsSearchVisible(!isSearchVisible)}
              className="md:hidden p-2 hover:bg-white/10 rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
              aria-label="Toggle search"
              aria-expanded={isSearchVisible}
              aria-controls="mobile-search"
            >
              <Search className="w-5 h-5" aria-hidden="true" />
            </button>

            <button 
              onClick={onCartClick}
              className="relative p-2 hover:bg-white/10 rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
              aria-label={`Shopping cart, ${cartCount} items`}
            >
              <ShoppingCart className="w-5 h-5" aria-hidden="true" />
              {cartCount > 0 && (
                <span className="absolute top-0 right-0 bg-white text-black text-[10px] font-bold w-4 h-4 flex items-center justify-center rounded-full" aria-hidden="true">
                  {cartCount}
                </span>
              )}
            </button>

            <div className="hidden md:flex items-center gap-4">
              {isAdmin && (
                <button 
                  onClick={() => setView(view === 'store' ? 'admin' : 'store')}
                  className="text-sm font-medium hover:text-gray-300 transition-colors"
                >
                  {view === 'store' ? 'Dashboard' : 'Back to Store'}
                </button>
              )}
              {user && (
                <div className="flex items-center gap-4">
                  <button 
                    onClick={handleLogout} 
                    className="p-2 hover:bg-white/10 rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
                    aria-label="Logout"
                  >
                    <LogOut className="w-5 h-5" aria-hidden="true" />
                  </button>
                </div>
              )}
            </div>

            <div className="lg:hidden">
              <button 
                onClick={() => setIsMenuOpen(!isMenuOpen)} 
                className="p-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-white rounded-full"
                aria-label="Toggle menu"
                aria-expanded={isMenuOpen}
                aria-controls="mobile-menu"
              >
                {isMenuOpen ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
              </button>
            </div>
          </div>
        </div>

        {/* Mobile Search Bar */}
        <AnimatePresence>
          {isSearchVisible && (
            <motion.div 
              id="mobile-search"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="md:hidden pb-4 overflow-hidden"
              role="search"
            >
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" aria-hidden="true" />
                <input 
                  type="text"
                  placeholder="Search products..."
                  aria-label="Search products"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full bg-white/5 border border-white/10 rounded-full py-2 pl-10 pr-4 text-sm focus:outline-none focus:border-white/30 transition-colors"
                />
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Mobile Menu */}
      <AnimatePresence>
        {isMenuOpen && (
          <motion.div 
            id="mobile-menu"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="lg:hidden bg-black border-b border-white/10 overflow-hidden"
          >
            <div className="px-4 pt-2 pb-6 space-y-2">
              {CATEGORIES.map(cat => (
                <a 
                  key={cat} 
                  href={`#${cat.toLowerCase().replace(' ', '-')}`}
                  onClick={() => setIsMenuOpen(false)}
                  className="block py-2 text-gray-400 hover:text-white"
                >
                  {cat}
                </a>
              ))}
              <div className="pt-4 border-t border-white/10">
                {isAdmin && (
                  <button 
                    onClick={() => { setView(view === 'store' ? 'admin' : 'store'); setIsMenuOpen(false); }}
                    className="block w-full text-left py-2 text-gray-400"
                  >
                    {view === 'store' ? 'Admin Dashboard' : 'View Store'}
                  </button>
                )}
                {user && (
                  <button 
                    onClick={() => { setView('orders'); setIsMenuOpen(false); }}
                    className="block w-full text-left py-2 text-gray-400"
                  >
                    Order History
                  </button>
                )}
                {user && (
                  <button 
                    onClick={() => { setView('orders'); setIsMenuOpen(false); }}
                    className="block w-full text-left py-2 text-gray-400"
                  >
                    Order History
                  </button>
                )}
                {user && (
                  <button onClick={handleLogout} className="block w-full text-left py-2 text-red-400">
                    Logout
                  </button>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </nav>
  );
}

function StoreView({ products, searchQuery, onAddToCart, onViewDetails, wishlist, onToggleWishlist }: { 
  products: Product[], 
  searchQuery: string,
  onAddToCart: (p: Product) => void,
  onViewDetails: (p: Product) => void,
  wishlist: WishlistItem[],
  onToggleWishlist: (productId: string) => void
}) {
  const [selectedCategory, setSelectedCategory] = useState<string | 'All'>('All');
  const [maxPrice, setMaxPrice] = useState<number>(1000000);
  const [showOnlyInStock, setShowOnlyInStock] = useState(false);

  const featuredProducts = products.filter(p => p.featured);

  const filteredProducts = useMemo(() => {
    return products.filter(p => {
      const categoryMatch = selectedCategory === 'All' || p.category === selectedCategory;
      const priceMatch = p.price <= maxPrice;
      const stockMatch = !showOnlyInStock || p.stock > 0;
      const searchMatch = searchQuery === '' || 
        p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        p.category.toLowerCase().includes(searchQuery.toLowerCase()) ||
        p.description?.toLowerCase().includes(searchQuery.toLowerCase());
      return categoryMatch && priceMatch && searchMatch && stockMatch;
    });
  }, [products, selectedCategory, maxPrice, searchQuery, showOnlyInStock]);

  const categoriesWithProducts = useMemo(() => {
    const cats = selectedCategory === 'All' ? CATEGORIES : [selectedCategory as typeof CATEGORIES[number]];
    return cats.filter(cat => filteredProducts.some(p => p.category === cat));
  }, [selectedCategory, filteredProducts]);

  return (
    <div className="space-y-20 pb-20">
      {/* Hero Section */}
      {searchQuery === '' && selectedCategory === 'All' && (
        <section className="relative h-[80vh] flex items-center justify-center overflow-hidden">
          <div className="absolute inset-0 z-0">
            <img 
              src="https://images.unsplash.com/photo-1515886657613-9f3515b0c78f?auto=format&fit=crop&q=80&w=1920" 
              alt="Hero"
              className="w-full h-full object-cover opacity-40"
              referrerPolicy="no-referrer"
            />
            <div className="absolute inset-0 bg-gradient-to-b from-black/20 via-black/60 to-black"></div>
          </div>
          
          <div className="relative z-10 text-center space-y-6 px-4">
            <motion.h2 
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="text-6xl md:text-8xl font-black tracking-tighter"
            >
              EMVOGUE
            </motion.h2>
            <motion.p 
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.2 }}
              className="text-xl md:text-2xl font-light tracking-widest text-gray-300"
            >
              BOLD. URBAN. UNISEX.
            </motion.p>
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.4 }}
            >
              <a 
                href="#products" 
                className="inline-block bg-white text-black px-8 py-4 rounded-full font-bold hover:scale-105 transition-transform"
              >
                SHOP COLLECTION
              </a>
            </motion.div>
          </div>
        </section>
      )}

      {/* Featured Slider */}
      {featuredProducts.length > 0 && selectedCategory === 'All' && searchQuery === '' && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <h3 className="text-3xl font-bold mb-8 tracking-tight">FEATURED ITEMS</h3>
          <ProductSlider products={featuredProducts} onAddToCart={onAddToCart} />
        </section>
      )}

      {/* Shop by Category */}
      {selectedCategory === 'All' && searchQuery === '' && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <h3 className="text-3xl font-bold mb-8 tracking-tight">SHOP BY CATEGORY</h3>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
            {CATEGORIES.map((cat, idx) => {
              const catImages: Record<string, string> = {
                "T-shirts": "https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?auto=format&fit=crop&q=80&w=400",
                "Baggy jeans": "https://images.unsplash.com/photo-1542272604-787c3835535d?auto=format&fit=crop&q=80&w=400",
                "Joggers": "https://images.unsplash.com/photo-1552374196-1ab2a1c593e8?auto=format&fit=crop&q=80&w=400",
                "Shorts": "https://images.unsplash.com/photo-1591195853828-11db59a44f6b?auto=format&fit=crop&q=80&w=400",
                "Watches": "https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&q=80&w=400",
                "Belts": "https://images.unsplash.com/photo-1624222247344-550fb60583dc?auto=format&fit=crop&q=80&w=400"
              };
              return (
                <motion.button
                  key={cat}
                  initial={{ opacity: 0, y: 20 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  transition={{ delay: idx * 0.1 }}
                  viewport={{ once: true }}
                  onClick={() => {
                    setSelectedCategory(cat);
                    document.getElementById('products')?.scrollIntoView({ behavior: 'smooth' });
                  }}
                  className="group relative aspect-square rounded-2xl overflow-hidden border border-white/5 hover:border-white/20 transition-all"
                >
                  <img 
                    src={catImages[cat]} 
                    alt={cat} 
                    className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500 opacity-60 group-hover:opacity-100"
                    referrerPolicy="no-referrer"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent" />
                  <span className="absolute bottom-4 left-4 text-[10px] font-black tracking-widest uppercase">{cat}</span>
                </motion.button>
              );
            })}
          </div>
        </section>
      )}

      {/* Filters Bar */}
      <div id="products" className={cn("max-w-7xl mx-auto px-4 sm:px-6 lg:px-8", searchQuery !== '' && "pt-12")}>
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-8 mb-12 bg-zinc-900/50 p-6 rounded-3xl border border-white/5">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by category">
            <button 
              onClick={() => setSelectedCategory('All')}
              className={cn(
                "px-4 py-2 rounded-full text-sm font-bold transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-white",
                selectedCategory === 'All' ? "bg-white text-black" : "bg-white/5 text-gray-400 hover:bg-white/10"
              )}
              aria-pressed={selectedCategory === 'All'}
            >
              All
            </button>
            {CATEGORIES.map(cat => (
              <button 
                key={cat}
                onClick={() => setSelectedCategory(cat)}
                className={cn(
                  "px-4 py-2 rounded-full text-sm font-bold transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-white",
                  selectedCategory === cat ? "bg-white text-black" : "bg-white/5 text-gray-400 hover:bg-white/10"
                )}
                aria-pressed={selectedCategory === cat}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-6">
            <div className="flex items-center gap-4 min-w-[200px]">
              <label htmlFor="price-range" className="text-xs font-bold text-gray-500 uppercase tracking-widest whitespace-nowrap">Max Price:</label>
              <input 
                id="price-range"
                type="range" 
                min="0" 
                max="1000000" 
                step="1000"
                value={maxPrice}
                onChange={(e) => setMaxPrice(Number(e.target.value))}
                className="w-full accent-white focus:outline-none focus-visible:ring-2 focus-visible:ring-white rounded-lg"
                aria-valuemin={0}
                aria-valuemax={1000000}
                aria-valuenow={maxPrice}
              />
            </div>

            <div className="flex items-center gap-2">
              <input 
                type="checkbox" 
                id="in-stock-filter"
                checked={showOnlyInStock}
                onChange={(e) => setShowOnlyInStock(e.target.checked)}
                className="w-4 h-4 rounded border-white/10 bg-black text-white focus:ring-0"
              />
              <label htmlFor="in-stock-filter" className="text-xs font-bold text-gray-400 uppercase tracking-widest cursor-pointer">In Stock Only</label>
            </div>
          </div>
        </div>

        {/* Product Listing */}
        <div className="space-y-32" aria-live="polite">
          {categoriesWithProducts.length > 0 ? (
            categoriesWithProducts.map((category, idx) => {
              const categoryProducts = filteredProducts.filter(p => p.category === category);
              
              return (
                <section key={category} id={category.toLowerCase().replace(' ', '-')} className="relative">
                  {idx > 0 && <div className="absolute -top-16 left-0 right-0 border-t border-white/5" aria-hidden="true" />}
                  <div className="flex justify-between items-end mb-12 border-b border-white/10 pb-6">
                    <div className="space-y-1">
                      <h3 className="text-5xl font-black tracking-tighter uppercase">{category}</h3>
                      <p className="text-gray-500 text-xs font-bold tracking-[0.2em] uppercase">Premium Collection</p>
                    </div>
                    <span className="text-gray-500 text-sm font-mono">{categoryProducts.length.toString().padStart(2, '0')} ITEMS</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-10">
                    {categoryProducts.map(product => (
                      <ProductCard 
                        key={product.id} 
                        product={product} 
                        onAddToCart={onAddToCart} 
                        onClick={() => onViewDetails(product)} 
                        isWishlisted={wishlist.some(item => item.productId === product.id)}
                        onToggleWishlist={() => onToggleWishlist(product.id)}
                      />
                    ))}
                  </div>
                </section>
              );
            })
          ) : (
            <div className="text-center py-20 space-y-4">
              <ShoppingBag className="w-12 h-12 mx-auto text-gray-600" />
              <h3 className="text-2xl font-bold">No products found</h3>
              <p className="text-gray-500">Try adjusting your filters or search to find what you're looking for.</p>
              <button 
                onClick={() => { setSelectedCategory('All'); setMaxPrice(1000000); }}
                className="text-white underline font-bold"
              >
                Clear all filters
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function ProductCard({ 
  product, 
  onAddToCart, 
  onClick, 
  isWishlisted, 
  onToggleWishlist 
}: { 
  product: Product, 
  onAddToCart: (p: Product) => void, 
  onClick: () => void,
  isWishlisted?: boolean,
  onToggleWishlist?: () => void
}) {
  const { formatPrice } = useCurrency();

  return (
    <motion.div 
      initial={{ opacity: 0, scale: 0.95 }}
      whileInView={{ opacity: 1, scale: 1 }}
      viewport={{ once: true }}
      className="group cursor-pointer flex flex-col"
      onClick={onClick}
    >
      <div className="relative aspect-[4/5] overflow-hidden bg-zinc-900 rounded-[2.5rem] mb-6 shadow-2xl border border-white/5 group-hover:border-white/20 transition-all duration-500">
        <img 
          src={product.image} 
          alt={product.name}
          className="w-full h-full object-cover transition-transform duration-1000 group-hover:scale-110"
          referrerPolicy="no-referrer"
        />
        
        {/* Wishlist Button */}
        {onToggleWishlist && (
          <button
            onClick={(e) => { e.stopPropagation(); onToggleWishlist(); }}
            className={cn(
              "absolute top-6 right-6 z-10 p-3 rounded-2xl backdrop-blur-xl border transition-all duration-300",
              isWishlisted 
                ? "bg-white text-black border-white" 
                : "bg-black/20 text-white border-white/20 hover:bg-white/10"
            )}
            aria-label={isWishlisted ? "Remove from wishlist" : "Add to wishlist"}
          >
            <Heart className={cn("w-5 h-5", isWishlisted && "fill-current")} />
          </button>
        )}

        <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-all duration-500 flex flex-col items-center justify-center p-6 gap-4 backdrop-blur-[2px]">
          <button 
            onClick={(e) => { e.stopPropagation(); onAddToCart(product); }}
            disabled={(product.stock || 0) <= 0}
            className="w-full bg-white text-black py-4 rounded-2xl font-black text-sm tracking-widest flex items-center justify-center gap-3 hover:bg-gray-200 transition-all active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
            aria-label={`Add ${product.name} to cart`}
          >
            <ShoppingCart className="w-5 h-5" aria-hidden="true" />
            {(product.stock || 0) <= 0 ? 'OUT OF STOCK' : 'ADD TO CART'}
          </button>
          <a 
            href={`${WHATSAPP_LINK}?text=I'm interested in ${product.name} (${product.price} NGN)`}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="w-full bg-white/10 backdrop-blur-xl text-white py-4 rounded-2xl font-black text-sm tracking-widest flex items-center justify-center gap-3 hover:bg-white/20 transition-all border border-white/20 active:scale-95"
            aria-label={`Order ${product.name} via WhatsApp`}
          >
            <MessageCircle className="w-5 h-5" aria-hidden="true" />
            WHATSAPP ORDER
          </a>
        </div>
      </div>
      <div className="px-2 space-y-2">
        <div className="flex justify-between items-start gap-4">
          <div className="space-y-1">
            <h4 className="font-black text-xl tracking-tighter leading-tight group-hover:text-gray-300 transition-colors">{product.name}</h4>
          </div>
          <div className="flex flex-col items-end gap-1">
            <span className="text-[10px] font-bold text-gray-500 uppercase tracking-widest border border-white/10 px-2 py-0.5 rounded-full">{product.category}</span>
            {(product.stock || 0) <= 5 && (
              <span className={cn(
                "text-[8px] font-black uppercase tracking-widest px-2 py-0.5 rounded",
                (product.stock || 0) === 0 ? "bg-red-500 text-white" : "bg-yellow-500 text-black"
              )}>
                {(product.stock || 0) === 0 ? 'OUT OF STOCK' : 'LOW STOCK'}
              </span>
            )}
          </div>
        </div>
        <div className="flex items-center justify-between pt-1">
          <p className="text-white font-black text-2xl tracking-tighter">{formatPrice(product.price)}</p>
          <div className="w-8 h-8 rounded-full bg-white/5 flex items-center justify-center group-hover:bg-white group-hover:text-black transition-all duration-500">
            <ArrowRight className="w-4 h-4" />
          </div>
        </div>
      </div>
    </motion.div>
  );
}



function WishlistView({ 
  products, 
  wishlist, 
  onAddToCart, 
  onViewDetails, 
  onToggleWishlist 
}: { 
  products: Product[], 
  wishlist: WishlistItem[], 
  onAddToCart: (p: Product) => void, 
  onViewDetails: (p: Product) => void,
  onToggleWishlist: (productId: string) => void
}) {
  const wishlistedProducts = useMemo(() => {
    return products.filter(p => wishlist.some(item => item.productId === p.id));
  }, [products, wishlist]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-16">
        <div className="space-y-2">
          <h2 className="text-6xl font-black tracking-tighter uppercase">Your Wishlist</h2>
          <p className="text-gray-500 font-medium tracking-widest uppercase text-sm">Saved items for later</p>
        </div>
        <div className="bg-zinc-900/50 px-6 py-3 rounded-2xl border border-white/5">
          <span className="text-white font-black text-2xl tracking-tighter">{wishlistedProducts.length.toString().padStart(2, '0')}</span>
          <span className="text-gray-500 text-xs font-bold uppercase tracking-widest ml-3">Items Saved</span>
        </div>
      </div>

      {wishlistedProducts.length > 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-10">
          {wishlistedProducts.map(product => (
            <ProductCard 
              key={product.id} 
              product={product} 
              onAddToCart={onAddToCart} 
              onClick={() => onViewDetails(product)} 
              isWishlisted={true}
              onToggleWishlist={() => onToggleWishlist(product.id)}
            />
          ))}
        </div>
      ) : (
        <div className="text-center py-32 space-y-8 bg-zinc-900/30 rounded-[3rem] border border-white/5 border-dashed">
          <div className="w-24 h-24 bg-white/5 rounded-full flex items-center justify-center mx-auto">
            <Heart className="w-10 h-10 text-gray-600" />
          </div>
          <div className="space-y-2">
            <h3 className="text-3xl font-bold tracking-tight">Your wishlist is empty</h3>
            <p className="text-gray-500 max-w-md mx-auto">Save items you love and they'll appear here. Start exploring our premium collection.</p>
          </div>
          <button 
            onClick={() => window.location.hash = '#products'}
            className="bg-white text-black px-10 py-4 rounded-2xl font-black tracking-widest hover:scale-105 transition-transform"
          >
            EXPLORE STORE
          </button>
        </div>
      )}
    </div>
  );
}

function ProductSlider({ products, onAddToCart }: { products: Product[], onAddToCart: (p: Product) => void }) {
  const [index, setIndex] = useState(0);
  const { formatPrice } = useCurrency();

  const next = () => setIndex((i) => (i + 1) % products.length);
  const prev = () => setIndex((i) => (i - 1 + products.length) % products.length);

  return (
    <div className="relative group overflow-hidden rounded-3xl h-[500px]" role="region" aria-roledescription="carousel" aria-label="Featured Products">
      <AnimatePresence mode="wait">
        <motion.div
          key={index}
          initial={{ opacity: 0, x: 100 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -100 }}
          className="absolute inset-0"
          aria-live="polite"
        >
          <img 
            src={products[index].image} 
            alt={products[index].name}
            className="w-full h-full object-cover"
            referrerPolicy="no-referrer"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black via-transparent to-transparent"></div>
          <div className="absolute bottom-0 left-0 p-8 space-y-4">
            <div className="space-y-1">
              <span className="bg-white text-black text-xs font-bold px-2 py-1 rounded uppercase tracking-widest">Featured</span>
              <h4 className="text-4xl font-black">{products[index].name}</h4>
              <p className="text-xl text-gray-300">{formatPrice(products[index].price)}</p>
            </div>
            <button 
              onClick={() => onAddToCart(products[index])}
              className="bg-white text-black px-6 py-3 rounded-xl font-bold flex items-center gap-2 hover:bg-gray-200 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
              aria-label={`Add featured product ${products[index].name} to cart`}
            >
              <ShoppingCart className="w-5 h-5" aria-hidden="true" />
              ADD TO CART
            </button>
          </div>
        </motion.div>
      </AnimatePresence>

      <button 
        onClick={prev} 
        className="absolute left-4 top-1/2 -translate-y-1/2 p-3 bg-black/50 backdrop-blur rounded-full hover:bg-white/20 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
        aria-label="Previous featured product"
      >
        <ChevronLeft aria-hidden="true" />
      </button>
      <button 
        onClick={next} 
        className="absolute right-4 top-1/2 -translate-y-1/2 p-3 bg-black/50 backdrop-blur rounded-full hover:bg-white/20 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
        aria-label="Next featured product"
      >
        <ChevronRight aria-hidden="true" />
      </button>
    </div>
  );
}

function ProductDetailModal({ product, onClose, onAddToCart, isWishlisted, onToggleWishlist }: { 
  product: Product, 
  onClose: () => void,
  onAddToCart: (p: Product) => void,
  isWishlisted?: boolean,
  onToggleWishlist?: () => void
}) {
  const [reviews, setReviews] = useState<Review[]>([]);
  const [newReview, setNewReview] = useState({ userName: '', rating: 5, comment: '' });
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const { formatPrice, currency } = useCurrency();

  useEffect(() => {
    const q = query(
      collection(db, 'reviews'), 
      where('productId', '==', product.id),
      where('status', '==', 'approved'),
      orderBy('createdAt', 'desc')
    );
    const unsubscribe = onSnapshot(q, (snapshot) => {
      setReviews(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) as Review[]);
    });
    return unsubscribe;
  }, [product.id]);

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await addDoc(collection(db, 'reviews'), {
        ...newReview,
        productId: product.id,
        status: 'pending',
        createdAt: serverTimestamp()
      });
      setSubmitted(true);
      setNewReview({ userName: '', rating: 5, comment: '' });
    } catch (error) {
      console.error("Error submitting review:", error);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
      <motion.div 
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        className="absolute inset-0 bg-black/90 backdrop-blur-md"
      />
      <motion.div 
        initial={{ opacity: 0, scale: 0.9, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.9, y: 20 }}
        className="relative bg-zinc-950 border border-white/10 w-full max-w-4xl max-h-[90vh] rounded-3xl overflow-hidden flex flex-col md:flex-row shadow-2xl"
        role="dialog"
        aria-modal="true"
        aria-labelledby="detail-title"
      >
        <button 
          onClick={onClose}
          className="absolute top-4 right-4 z-10 p-2 bg-black/50 hover:bg-black/80 rounded-full transition-colors"
          aria-label="Close details"
        >
          <X className="w-6 h-6" />
        </button>

        <div className="md:w-1/2 h-64 md:h-auto relative">
          {product.video ? (
            <video 
              src={product.video} 
              className="w-full h-full object-cover" 
              controls 
              autoPlay 
              muted 
              loop
            />
          ) : (
            <img 
              src={product.image} 
              alt={product.name} 
              className="w-full h-full object-cover"
              referrerPolicy="no-referrer"
            />
          )}
        </div>

        <div className="md:w-1/2 flex flex-col overflow-y-auto p-8 space-y-8">
          <div className="space-y-4">
            <div className="space-y-2">
              <div className="flex justify-between items-start">
                <span className="text-xs font-bold text-gray-500 uppercase tracking-widest">{product.category}</span>
                <span className={cn(
                  "text-[10px] font-bold px-2 py-0.5 rounded uppercase",
                  (product.stock || 0) <= 5 ? "bg-red-500/10 text-red-500" : "bg-green-500/10 text-green-500"
                )}>
                  {product.stock || 0} in stock
                </span>
              </div>
              <h2 id="detail-title" className="text-4xl font-black tracking-tighter">{product.name}</h2>
              <p className="text-2xl font-bold text-white">{formatPrice(product.price)}</p>
            </div>

            {product.description && (
              <p className="text-gray-400 text-sm leading-relaxed">{product.description}</p>
            )}
            
            <div className="flex gap-4">
              <button 
                onClick={() => { onAddToCart(product); onClose(); }}
                disabled={(product.stock || 0) <= 0}
                className="flex-1 bg-white text-black py-4 rounded-2xl font-bold flex items-center justify-center gap-2 hover:bg-gray-200 transition-transform active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <ShoppingCart className="w-5 h-5" />
                {(product.stock || 0) <= 0 ? 'OUT OF STOCK' : 'ADD TO CART'}
              </button>
              {onToggleWishlist && (
                <button 
                  onClick={onToggleWishlist}
                  className={cn(
                    "p-4 border rounded-2xl transition-all duration-300",
                    isWishlisted 
                      ? "bg-white text-black border-white" 
                      : "bg-zinc-900 border-white/10 hover:bg-zinc-800 text-white"
                  )}
                  aria-label={isWishlisted ? "Remove from wishlist" : "Add to wishlist"}
                >
                  <Heart className={cn("w-6 h-6", isWishlisted && "fill-current")} />
                </button>
              )}
              <a 
                href={`${WHATSAPP_LINK}?text=${encodeURIComponent(`I'm interested in ${product.name} (${formatPrice(product.price)})`)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="p-4 bg-zinc-900 border border-white/10 rounded-2xl hover:bg-zinc-800 transition-colors"
                aria-label="Order via WhatsApp"
              >
                <MessageCircle className="w-6 h-6" />
              </a>
            </div>
          </div>

          <div className="space-y-6 border-t border-white/10 pt-8">
            <h3 className="text-xl font-bold flex items-center gap-2">
              <Star className="w-5 h-5 fill-white" />
              REVIEWS ({reviews.length})
            </h3>

            {/* Review Form */}
            {!submitted ? (
              <form onSubmit={handleSubmitReview} className="space-y-4 bg-white/5 p-6 rounded-2xl border border-white/5">
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label className="text-[10px] uppercase font-bold text-gray-500">Your Name</label>
                    <input 
                      required
                      value={newReview.userName}
                      onChange={e => setNewReview({...newReview, userName: e.target.value})}
                      className="w-full bg-black border border-white/10 rounded-xl px-4 py-2 text-sm focus:outline-none focus:border-white transition-colors"
                      placeholder="John Doe"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] uppercase font-bold text-gray-500">Rating</label>
                    <select 
                      value={newReview.rating}
                      onChange={e => setNewReview({...newReview, rating: Number(e.target.value)})}
                      className="w-full bg-black border border-white/10 rounded-xl px-4 py-2 text-sm focus:outline-none focus:border-white transition-colors"
                    >
                      {[5,4,3,2,1].map(n => <option key={n} value={n}>{n} Stars</option>)}
                    </select>
                  </div>
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] uppercase font-bold text-gray-500">Comment</label>
                  <textarea 
                    required
                    value={newReview.comment}
                    onChange={e => setNewReview({...newReview, comment: e.target.value})}
                    className="w-full bg-black border border-white/10 rounded-xl px-4 py-2 text-sm focus:outline-none focus:border-white transition-colors h-24 resize-none"
                    placeholder="Tell us what you think..."
                  />
                </div>
                <button 
                  disabled={submitting}
                  className="w-full bg-white text-black py-3 rounded-xl font-bold text-sm hover:bg-gray-200 transition-colors disabled:opacity-50"
                >
                  {submitting ? 'SUBMITTING...' : 'SUBMIT REVIEW'}
                </button>
              </form>
            ) : (
              <div className="bg-green-500/10 border border-green-500/20 p-6 rounded-2xl text-center space-y-2">
                <Check className="w-8 h-8 text-green-500 mx-auto" />
                <h4 className="font-bold text-green-500">Review Submitted!</h4>
                <p className="text-xs text-gray-400">Your review is pending moderation and will appear soon.</p>
                <button onClick={() => setSubmitted(false)} className="text-xs text-white underline">Write another</button>
              </div>
            )}

            {/* Reviews List */}
            <div className="space-y-6">
              {reviews.length === 0 ? (
                <p className="text-gray-500 text-sm text-center py-8">No reviews yet. Be the first to review!</p>
              ) : (
                reviews.map(review => (
                  <div key={review.id} className="space-y-2">
                    <div className="flex justify-between items-center">
                      <h5 className="font-bold text-sm">{review.userName}</h5>
                      <div className="flex gap-0.5">
                        {[...Array(5)].map((_, i) => (
                          <Star 
                            key={i} 
                            className={cn(
                              "w-3 h-3",
                              i < review.rating ? "fill-white text-white" : "text-gray-700"
                            )} 
                          />
                        ))}
                      </div>
                    </div>
                    <p className="text-sm text-gray-400 leading-relaxed">{review.comment}</p>
                    <p className="text-[10px] text-gray-600 uppercase tracking-widest">
                      {review.createdAt?.toDate().toLocaleDateString()}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </motion.div>
    </div>
  );
}

function CartDrawer({ isOpen, onClose, cart, updateQuantity, removeFromCart, user, clearCart }: { 
  isOpen: boolean, 
  onClose: () => void,
  cart: { product: Product; quantity: number }[],
  updateQuantity: (id: string, delta: number) => void,
  removeFromCart: (id: string) => void,
  user: FirebaseUser | null,
  clearCart: () => void
}) {
  const { formatPrice, currency } = useCurrency();
  const [discountCode, setDiscountCode] = useState('');
  const [appliedDiscount, setAppliedDiscount] = useState<DiscountCode | null>(null);
  const [discountError, setDiscountError] = useState<string | null>(null);
  const [checkingDiscount, setCheckingDiscount] = useState(false);

  const subtotal = cart.reduce((acc, item) => acc + (item.product.price * item.quantity), 0);
  
  const discountAmount = appliedDiscount 
    ? (appliedDiscount.type === 'percentage' ? (subtotal * appliedDiscount.value / 100) : appliedDiscount.value)
    : 0;
  
  const total = Math.max(0, subtotal - discountAmount);

  const handleApplyDiscount = async () => {
    if (!discountCode) return;
    setCheckingDiscount(true);
    setDiscountError(null);
    try {
      const q = query(collection(db, 'discountCodes'), where('code', '==', discountCode.toUpperCase()), where('active', '==', true));
      const snapshot = await getDocs(q);
      if (snapshot.empty) {
        setDiscountError('Invalid or expired code');
        setAppliedDiscount(null);
      } else {
        setAppliedDiscount({ id: snapshot.docs[0].id, ...snapshot.docs[0].data() } as DiscountCode);
      }
    } catch (error) {
      setDiscountError('Error validating code');
    } finally {
      setCheckingDiscount(false);
    }
  };

  const handleCheckout = async () => {
    if (!user) {
      alert('Please login to place an order');
      return;
    }

    try {
      // 1. Save order to Firestore
      const orderData = {
        userId: user.uid,
        items: cart.map(item => ({
          productId: item.product.id,
          name: item.product.name,
          price: item.product.price,
          quantity: item.quantity,
          image: item.product.image
        })),
        total: total,
        currency: currency,
        status: 'pending',
        createdAt: serverTimestamp()
      };

      const orderRef = await addDoc(collection(db, 'orders'), orderData);

      // 2. Decrement stock for each product
      for (const item of cart) {
        const productRef = doc(db, 'products', item.product.id);
        await updateDoc(productRef, {
          stock: increment(-item.quantity)
        });
      }

      // 3. Open WhatsApp
      const itemsList = cart.map(item => `- ${item.product.name} x${item.quantity} (${formatPrice(item.product.price * item.quantity)})`).join('\n');
      const message = `Hello Emvogue! I've placed an order (ID: ${orderRef.id.slice(0, 8)}):\n\n${itemsList}\n\nSubtotal: ${formatPrice(subtotal)}\nDiscount: ${formatPrice(discountAmount)}\nTotal: ${formatPrice(total)}`;
      window.open(`${WHATSAPP_LINK}?text=${encodeURIComponent(message)}`, '_blank');

      // 4. Clear cart and close
      clearCart();
      onClose();
    } catch (error) {
      console.error("Error placing order:", error);
      alert('Failed to place order. Please try again.');
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[100]"
          />
          <motion.div 
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            className="fixed top-0 right-0 h-full w-full max-w-md bg-zinc-950 z-[101] shadow-2xl border-l border-white/10 flex flex-col"
            role="dialog"
            aria-modal="true"
            aria-label="Shopping Cart"
          >
            <div className="p-6 border-b border-white/10 flex justify-between items-center">
              <h3 className="text-xl font-bold flex items-center gap-2">
                <ShoppingCart className="w-5 h-5" aria-hidden="true" />
                YOUR CART
              </h3>
              <button 
                onClick={onClose} 
                className="p-2 hover:bg-white/10 rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
                aria-label="Close cart"
              >
                <X aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-6" aria-live="polite">
              {cart.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center space-y-4">
                  <ShoppingBag className="w-12 h-12 text-gray-700" aria-hidden="true" />
                  <p className="text-gray-500">Your cart is empty</p>
                  <button onClick={onClose} className="text-white font-bold underline focus:outline-none focus-visible:ring-2 focus-visible:ring-white rounded px-2">Continue Shopping</button>
                </div>
              ) : (
                cart.map(item => (
                  <div key={item.product.id} className="flex gap-4">
                    <img src={item.product.image} alt={item.product.name} className="w-20 h-24 object-cover rounded-lg bg-zinc-900" referrerPolicy="no-referrer" />
                    <div className="flex-1 space-y-2">
                      <div className="flex justify-between">
                        <h4 className="font-bold">{item.product.name}</h4>
                        <button 
                          onClick={() => removeFromCart(item.product.id)} 
                          className="text-gray-500 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-white rounded-full p-1"
                          aria-label={`Remove ${item.product.name} from cart`}
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </div>
                      <p className="text-sm text-gray-400">{formatPrice(item.product.price)}</p>
                      <div className="flex items-center gap-3">
                        <button 
                          onClick={() => updateQuantity(item.product.id, -1)}
                          className="w-8 h-8 rounded-full border border-white/10 flex items-center justify-center hover:bg-white/10 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
                          aria-label={`Decrease quantity of ${item.product.name}`}
                        >
                          <Minus className="w-3 h-3" aria-hidden="true" />
                        </button>
                        <span className="text-sm font-bold" aria-label={`Quantity: ${item.quantity}`}>{item.quantity}</span>
                        <button 
                          onClick={() => updateQuantity(item.product.id, 1)}
                          className="w-8 h-8 rounded-full border border-white/10 flex items-center justify-center hover:bg-white/10 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
                          aria-label={`Increase quantity of ${item.product.name}`}
                        >
                          <Plus className="w-3 h-3" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>

            {cart.length > 0 && (
              <div className="p-6 border-t border-white/10 space-y-6 bg-zinc-900/50">
                {/* Discount Code */}
                <div className="space-y-2">
                  <div className="flex gap-2">
                    <input 
                      type="text"
                      placeholder="DISCOUNT CODE"
                      value={discountCode}
                      onChange={(e) => setDiscountCode(e.target.value)}
                      className="flex-1 bg-black border border-white/10 rounded-xl px-4 py-2 text-xs focus:outline-none focus:border-white transition-colors"
                    />
                    <button 
                      onClick={handleApplyDiscount}
                      disabled={checkingDiscount || !discountCode}
                      className="bg-white text-black px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest hover:bg-gray-200 transition-colors disabled:opacity-50"
                    >
                      {checkingDiscount ? '...' : 'APPLY'}
                    </button>
                  </div>
                  {discountError && <p className="text-[10px] text-red-500 font-bold">{discountError}</p>}
                  {appliedDiscount && (
                    <div className="flex justify-between items-center bg-green-500/10 border border-green-500/20 px-3 py-2 rounded-lg">
                      <span className="text-[10px] text-green-500 font-bold uppercase tracking-widest">Code Applied: {appliedDiscount.code}</span>
                      <button onClick={() => setAppliedDiscount(null)} className="text-green-500 hover:text-green-400">
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <div className="flex justify-between items-center text-sm">
                    <span className="text-gray-400">Subtotal</span>
                    <span className="font-bold">{formatPrice(subtotal)}</span>
                  </div>
                  {appliedDiscount && (
                    <div className="flex justify-between items-center text-sm text-green-500">
                      <span>Discount</span>
                      <span>-{formatPrice(discountAmount)}</span>
                    </div>
                  )}
                  <div className="flex justify-between items-end pt-2 border-t border-white/5">
                    <span className="text-gray-400 text-sm">Total</span>
                    <span className="text-2xl font-black">{formatPrice(total)}</span>
                  </div>
                </div>

                <button 
                  onClick={handleCheckout}
                  className="w-full bg-white text-black py-4 rounded-2xl font-bold flex items-center justify-center gap-2 hover:bg-gray-200 transition-transform active:scale-95"
                >
                  CHECKOUT VIA WHATSAPP
                  <ArrowRight className="w-5 h-5" />
                </button>
              </div>
            )}
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}

function AdminView({ products, user, isAdmin }: { 
  products: Product[], 
  user: FirebaseUser | null,
  isAdmin: boolean
}) {
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [isAdding, setIsAdding] = useState(false);
  const [activeTab, setActiveTab] = useState<'products' | 'reviews' | 'discounts'>('products');
  const [adminCategory, setAdminCategory] = useState<string | 'All'>('All');

  const filteredAdminProducts = products.filter(p => adminCategory === 'All' || p.category === adminCategory);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [discountCodes, setDiscountCodes] = useState<DiscountCode[]>([]);
  const [isAddingDiscount, setIsAddingDiscount] = useState(false);
  const [newDiscount, setNewDiscount] = useState<{ code: string; type: 'percentage' | 'fixed'; value: number; active: boolean }>({ code: '', type: 'percentage', value: 0, active: true });
  const { formatPrice } = useCurrency();

  useEffect(() => {
    if (!isAdmin) return;
    const q = query(collection(db, 'reviews'), orderBy('createdAt', 'desc'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      setReviews(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) as Review[]);
    });
    return unsubscribe;
  }, [isAdmin]);

  useEffect(() => {
    if (!isAdmin) return;
    const q = query(collection(db, 'discountCodes'), orderBy('createdAt', 'desc'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      setDiscountCodes(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) as DiscountCode[]);
    });
    return unsubscribe;
  }, [isAdmin]);

  const handleApproveReview = async (reviewId: string) => {
    await updateDoc(doc(db, 'reviews', reviewId), { status: 'approved' });
  };

  const handleDeleteReview = async (reviewId: string) => {
    if (confirm('Delete this review?')) {
      await deleteDoc(doc(db, 'reviews', reviewId));
    }
  };

  const seedDemoProducts = async () => {
    if (!confirm('This will add 6 premium demo products to your store. Continue?')) return;
    
    const demoProducts = [
      {
        name: "Urban Oversized Tee",
        price: 15000,
        image: "https://images.unsplash.com/photo-1521572267360-ee0c2909d518?auto=format&fit=crop&q=80&w=1000",
        category: "T-shirts",
        featured: true,
        stock: 50,
        description: "Premium heavy cotton oversized t-shirt for the ultimate street look."
      },
      {
        name: "Distressed Baggy Jeans",
        price: 28000,
        image: "https://images.unsplash.com/photo-1541099649105-f69ad21f3246?auto=format&fit=crop&q=80&w=1000",
        category: "Baggy jeans",
        featured: true,
        stock: 30,
        description: "Vintage wash baggy jeans with signature distressing."
      },
      {
        name: "Tech Fleece Joggers",
        price: 22000,
        image: "https://images.unsplash.com/photo-1552346154-21d32810aba3?auto=format&fit=crop&q=80&w=1000",
        category: "Joggers",
        featured: true,
        stock: 45,
        description: "Lightweight tech fleece joggers for maximum comfort and style."
      },
      {
        name: "Midnight Stealth Watch",
        price: 55000,
        image: "https://images.unsplash.com/photo-1524592091275-61f31780ce74?auto=format&fit=crop&q=80&w=1000",
        category: "Watches",
        featured: false,
        stock: 15,
        description: "All-black minimalist watch with sapphire crystal glass."
      },
      {
        name: "Classic Leather Belt",
        price: 12000,
        image: "https://images.unsplash.com/photo-1624222247344-550fb60583dc?auto=format&fit=crop&q=80&w=1000",
        category: "Belts",
        featured: false,
        stock: 100,
        description: "Genuine full-grain leather belt with brushed steel buckle."
      },
      {
        name: "Cargo Utility Shorts",
        price: 18000,
        image: "https://images.unsplash.com/photo-1591195853828-11db59a44f6b?auto=format&fit=crop&q=80&w=1000",
        category: "Shorts",
        featured: false,
        stock: 40,
        description: "Functional cargo shorts with multiple utility pockets."
      }
    ];

    try {
      for (const prod of demoProducts) {
        await addDoc(collection(db, 'products'), {
          ...prod,
          createdAt: serverTimestamp()
        });
      }
      alert('Demo products added successfully!');
    } catch (error) {
      console.error("Error seeding products:", error);
      alert('Failed to seed products.');
    }
  };

  if (!isAdmin) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center space-y-4">
        <h2 className="text-2xl font-bold">Access Denied</h2>
        <p className="text-gray-400">You must be an admin to view this page.</p>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-12">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
        <div className="space-y-2">
          <h2 className="text-4xl font-black tracking-tighter">ADMIN DASHBOARD</h2>
          <div className="flex gap-4">
            <button 
              onClick={() => setActiveTab('products')}
              className={cn(
                "text-sm font-bold uppercase tracking-widest pb-1 border-b-2 transition-all",
                activeTab === 'products' ? "text-white border-white" : "text-gray-500 border-transparent hover:text-gray-300"
              )}
            >
              Products
            </button>
            <button 
              onClick={() => setActiveTab('reviews')}
              className={cn(
                "text-sm font-bold uppercase tracking-widest pb-1 border-b-2 transition-all",
                activeTab === 'reviews' ? "text-white border-white" : "text-gray-500 border-transparent hover:text-gray-300"
              )}
            >
              Reviews ({reviews.filter(r => r.status === 'pending').length} pending)
            </button>
            <button 
              onClick={() => setActiveTab('discounts')}
              className={cn(
                "text-sm font-bold uppercase tracking-widest pb-1 border-b-2 transition-all",
                activeTab === 'discounts' ? "text-white border-white" : "text-gray-500 border-transparent hover:text-gray-300"
              )}
            >
              Discounts
            </button>
          </div>
        </div>
        
        {activeTab === 'products' && (
          <div className="flex flex-wrap gap-4">
            <select 
              value={adminCategory}
              onChange={(e) => setAdminCategory(e.target.value)}
              className="bg-zinc-900 text-white px-4 py-3 rounded-xl font-bold border border-white/10 focus:outline-none focus:border-white transition-colors text-sm"
            >
              <option value="All">All Categories</option>
              {CATEGORIES.map(cat => <option key={cat} value={cat}>{cat}</option>)}
            </select>
            <button 
              onClick={seedDemoProducts}
              className="bg-zinc-900 text-white px-6 py-3 rounded-xl font-bold flex items-center gap-2 hover:bg-zinc-800 transition-colors border border-white/10"
            >
              SEED DEMO DATA
            </button>
            <button 
              onClick={() => setIsAdding(true)}
              className="bg-white text-black px-6 py-3 rounded-xl font-bold flex items-center gap-2 hover:bg-gray-200 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
              aria-label="Add new product"
            >
              <Plus className="w-5 h-5" aria-hidden="true" />
              ADD PRODUCT
            </button>
          </div>
        )}
      </div>

      {activeTab === 'products' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredAdminProducts.map(product => (
            <div key={product.id} className="bg-zinc-900 rounded-2xl overflow-hidden border border-white/5 flex flex-col">
              <div className="aspect-video relative">
                {product.video ? (
                  <video 
                    src={product.video} 
                    className="w-full h-full object-cover" 
                    muted 
                    loop 
                    onMouseOver={e => (e.target as HTMLVideoElement).play()} 
                    onMouseOut={e => (e.target as HTMLVideoElement).pause()}
                  />
                ) : (
                  <img src={product.image} alt={product.name} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                )}
                {product.featured && (
                  <span className="absolute top-2 right-2 bg-yellow-500 text-black text-[10px] font-bold px-2 py-0.5 rounded">FEATURED</span>
                )}
              </div>
              <div className="p-4 flex-1 flex flex-col justify-between">
                <div>
                  <h4 className="font-bold text-lg">{product.name}</h4>
                  <div className="flex justify-between items-center">
                    <p className="text-gray-400 text-sm">{product.category}</p>
                    <span className={cn(
                      "text-[10px] font-bold px-2 py-0.5 rounded uppercase",
                      (product.stock || 0) <= 5 ? "bg-red-500/10 text-red-500" : "bg-green-500/10 text-green-500"
                    )}>
                      Stock: {product.stock || 0}
                    </span>
                  </div>
                  <p className="text-white font-medium mt-1">{formatPrice(product.price)}</p>
                </div>
                <div className="flex gap-2 mt-4">
                  <button 
                    onClick={() => setEditingProduct(product)}
                    className="flex-1 bg-white/10 hover:bg-white/20 py-2 rounded-lg flex items-center justify-center gap-2 transition-colors text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
                    aria-label={`Edit ${product.name}`}
                  >
                    <Edit2 className="w-4 h-4" aria-hidden="true" />
                    Edit
                  </button>
                  <button 
                    onClick={async () => {
                      if (confirm(`Delete ${product.name}?`)) {
                        await deleteDoc(doc(db, 'products', product.id));
                      }
                    }}
                    className="flex-1 bg-red-500/10 hover:bg-red-500/20 text-red-500 py-2 rounded-lg flex items-center justify-center gap-2 transition-colors text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
                    aria-label={`Delete ${product.name}`}
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                    Delete
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : activeTab === 'reviews' ? (
        <div className="space-y-4">
          {reviews.length === 0 ? (
            <div className="text-center py-20 bg-zinc-900/50 rounded-3xl border border-white/5">
              <Star className="w-12 h-12 mx-auto text-gray-700 mb-4" />
              <p className="text-gray-500">No reviews to moderate.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4">
              {reviews.map(review => {
                const product = products.find(p => p.id === review.productId);
                return (
                  <div key={review.id} className="bg-zinc-900 p-6 rounded-2xl border border-white/5 flex flex-col md:flex-row justify-between gap-6">
                    <div className="flex gap-4">
                      {product && (
                        <img src={product.image} className="w-16 h-16 object-cover rounded-lg shrink-0" referrerPolicy="no-referrer" />
                      )}
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <h4 className="font-bold">{review.userName}</h4>
                          <span className={cn(
                            "text-[10px] font-bold px-2 py-0.5 rounded uppercase",
                            review.status === 'approved' ? "bg-green-500/10 text-green-500" : "bg-yellow-500/10 text-yellow-500"
                          )}>
                            {review.status}
                          </span>
                        </div>
                        <div className="flex gap-0.5">
                          {[...Array(5)].map((_, i) => (
                            <Star key={i} className={cn("w-3 h-3", i < review.rating ? "fill-white text-white" : "text-gray-700")} />
                          ))}
                        </div>
                        <p className="text-sm text-gray-400 italic">"{review.comment}"</p>
                        {product && <p className="text-[10px] text-gray-600">Product: {product.name}</p>}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {review.status === 'pending' && (
                        <button 
                          onClick={() => handleApproveReview(review.id)}
                          className="bg-green-500 text-white px-4 py-2 rounded-lg text-xs font-bold hover:bg-green-600 transition-colors flex items-center gap-2"
                        >
                          <Check className="w-3 h-3" />
                          Approve
                        </button>
                      )}
                      <button 
                        onClick={() => handleDeleteReview(review.id)}
                        className="bg-red-500/10 text-red-500 px-4 py-2 rounded-lg text-xs font-bold hover:bg-red-500/20 transition-colors flex items-center gap-2"
                      >
                        <Trash2 className="w-3 h-3" />
                        Delete
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          <div className="flex justify-between items-center">
            <h3 className="text-xl font-bold">Discount Codes</h3>
            <button 
              onClick={() => setIsAddingDiscount(true)}
              className="bg-white text-black px-4 py-2 rounded-lg text-xs font-bold hover:bg-gray-200 transition-colors flex items-center gap-2"
            >
              <Plus className="w-4 h-4" />
              Add Code
            </button>
          </div>

          {isAddingDiscount && (
            <div className="bg-zinc-900 p-6 rounded-2xl border border-white/10 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-gray-500 uppercase tracking-widest">Code</label>
                  <input 
                    type="text" 
                    value={newDiscount.code} 
                    onChange={(e) => setNewDiscount(prev => ({ ...prev, code: e.target.value.toUpperCase() }))}
                    className="w-full bg-black border border-white/10 rounded-lg px-4 py-2 text-sm focus:outline-none focus:border-white"
                    placeholder="SUMMER20"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-gray-500 uppercase tracking-widest">Type</label>
                  <select 
                    value={newDiscount.type} 
                    onChange={(e) => setNewDiscount(prev => ({ ...prev, type: e.target.value as 'percentage' | 'fixed' }))}
                    className="w-full bg-black border border-white/10 rounded-lg px-4 py-2 text-sm focus:outline-none focus:border-white"
                  >
                    <option value="percentage">Percentage (%)</option>
                    <option value="fixed">Fixed Amount</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-gray-500 uppercase tracking-widest">Value</label>
                  <input 
                    type="number" 
                    value={newDiscount.value} 
                    onChange={(e) => setNewDiscount(prev => ({ ...prev, value: Number(e.target.value) }))}
                    className="w-full bg-black border border-white/10 rounded-lg px-4 py-2 text-sm focus:outline-none focus:border-white"
                  />
                </div>
                <div className="flex items-end gap-2">
                  <button 
                    onClick={async () => {
                      if (!newDiscount.code || newDiscount.value <= 0) return;
                      await addDoc(collection(db, 'discountCodes'), {
                        ...newDiscount,
                        createdAt: serverTimestamp()
                      });
                      setIsAddingDiscount(false);
                      setNewDiscount({ code: '', type: 'percentage', value: 0, active: true });
                    }}
                    className="flex-1 bg-white text-black py-2 rounded-lg text-xs font-bold hover:bg-gray-200"
                  >
                    Save
                  </button>
                  <button 
                    onClick={() => setIsAddingDiscount(false)}
                    className="flex-1 bg-white/5 text-white py-2 rounded-lg text-xs font-bold hover:bg-white/10"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4">
            {discountCodes.map(code => (
              <div key={code.id} className="bg-zinc-900 p-6 rounded-2xl border border-white/5 flex justify-between items-center">
                <div className="space-y-1">
                  <h4 className="text-lg font-black tracking-widest">{code.code}</h4>
                  <p className="text-xs text-gray-500">
                    {code.type === 'percentage' ? `${code.value}% off` : `${code.value} off`} • 
                    <span className={code.active ? "text-green-500" : "text-red-500"}> {code.active ? 'Active' : 'Inactive'}</span>
                  </p>
                </div>
                <div className="flex gap-2">
                  <button 
                    onClick={async () => {
                      await updateDoc(doc(db, 'discountCodes', code.id), { active: !code.active });
                    }}
                    className="bg-white/5 hover:bg-white/10 text-white px-4 py-2 rounded-lg text-xs font-bold transition-colors"
                  >
                    {code.active ? 'Deactivate' : 'Activate'}
                  </button>
                  <button 
                    onClick={async () => {
                      if (confirm('Delete this code?')) {
                        await deleteDoc(doc(db, 'discountCodes', code.id));
                      }
                    }}
                    className="bg-red-500/10 hover:bg-red-500/20 text-red-500 px-4 py-2 rounded-lg text-xs font-bold transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <AnimatePresence>
        {(isAdding || editingProduct) && (
          <ProductModal 
            product={editingProduct} 
            onClose={() => { setEditingProduct(null); setIsAdding(false); }} 
          />
        )}
      </AnimatePresence>
    </div>
  );
}

function ProductModal({ product, onClose }: { product: Product | null, onClose: () => void }) {
  const [formData, setFormData] = useState({
    name: product?.name || '',
    price: product?.price || 0,
    image: product?.image || '',
    video: product?.video || '',
    category: product?.category || 'T-shirts',
    featured: product?.featured || false,
    stock: product?.stock || 0,
    description: product?.description || ''
  });
  const [uploading, setUploading] = useState<'image' | 'video' | null>(null);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>, type: 'image' | 'video') => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Check file size (e.g., 50MB limit)
    const maxSize = type === 'video' ? 50 * 1024 * 1024 : 5 * 1024 * 1024;
    if (file.size > maxSize) {
      setUploadError(`File too large. Max size for ${type} is ${maxSize / (1024 * 1024)}MB.`);
      return;
    }

    setUploading(type);
    setUploadProgress(0);
    setUploadError(null);

    try {
      const storageRef = ref(storage, `${type}s/${Date.now()}_${file.name}`);
      const uploadTask = uploadBytesResumable(storageRef, file);

      uploadTask.on('state_changed', 
        (snapshot) => {
          const progress = (snapshot.bytesTransferred / snapshot.totalBytes) * 100;
          setUploadProgress(Math.round(progress));
        }, 
        (error) => {
          console.error("Upload failed", error);
          setUploadError(`Failed to upload ${type}. Please try again.`);
          setUploading(null);
        }, 
        async () => {
          const url = await getDownloadURL(uploadTask.snapshot.ref);
          setFormData(prev => ({ ...prev, [type]: url }));
          setUploading(null);
          setUploadProgress(0);
        }
      );
    } catch (error) {
      console.error("Upload failed", error);
      setUploadError(`Failed to upload ${type}. Please try again.`);
      setUploading(null);
    } finally {
      // Clear the input value so the same file can be selected again if needed
      e.target.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (product) {
        await updateDoc(doc(db, 'products', product.id), formData);
      } else {
        await addDoc(collection(db, 'products'), {
          ...formData,
          createdAt: serverTimestamp()
        });
      }
      onClose();
    } catch (error) {
      console.error("Error saving product", error);
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <motion.div 
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        className="absolute inset-0 bg-black/80 backdrop-blur-sm"
      />
      <motion.div 
        initial={{ opacity: 0, scale: 0.9, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.9, y: 20 }}
        className="relative bg-zinc-900 border border-white/10 w-full max-w-md rounded-3xl p-8 shadow-2xl"
      >
        <h3 id="modal-title" className="text-2xl font-bold mb-6">{product ? 'Edit Product' : 'Add New Product'}</h3>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1">
            <label htmlFor="product-name" className="text-xs text-gray-400 uppercase font-bold">Product Name</label>
            <input 
              id="product-name"
              required
              value={formData.name}
              onChange={e => setFormData({...formData, name: e.target.value})}
              className="w-full bg-black border border-white/10 rounded-xl px-4 py-3 focus:outline-none focus:border-white focus-visible:ring-2 focus-visible:ring-white transition-colors"
              placeholder="e.g. Urban Oversized Tee"
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1">
              <label htmlFor="product-price" className="text-xs text-gray-400 uppercase font-bold">Base Price (NGN)</label>
              <input 
                id="product-price"
                required
                type="number"
                value={formData.price}
                onChange={e => setFormData({...formData, price: Number(e.target.value)})}
                className="w-full bg-black border border-white/10 rounded-xl px-4 py-3 focus:outline-none focus:border-white focus-visible:ring-2 focus-visible:ring-white transition-colors"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="product-category" className="text-xs text-gray-400 uppercase font-bold">Category</label>
              <select 
                id="product-category"
                value={formData.category}
                onChange={e => setFormData({...formData, category: e.target.value as any})}
                className="w-full bg-black border border-white/10 rounded-xl px-4 py-3 focus:outline-none focus:border-white focus-visible:ring-2 focus-visible:ring-white transition-colors"
              >
                {CATEGORIES.map(cat => <option key={cat} value={cat}>{cat}</option>)}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-4">
            <div className="space-y-1">
              <label htmlFor="product-stock" className="text-xs text-gray-400 uppercase font-bold">Stock</label>
              <input 
                id="product-stock"
                type="number"
                value={formData.stock}
                onChange={e => setFormData({...formData, stock: Number(e.target.value)})}
                className="w-full bg-black border border-white/10 rounded-xl px-4 py-3 focus:outline-none focus:border-white focus-visible:ring-2 focus-visible:ring-white transition-colors"
              />
            </div>
          </div>
          <div className="space-y-1">
            <label htmlFor="product-description" className="text-xs text-gray-400 uppercase font-bold">Description</label>
            <textarea 
              id="product-description"
              value={formData.description}
              onChange={e => setFormData({...formData, description: e.target.value})}
              className="w-full bg-black border border-white/10 rounded-xl px-4 py-3 focus:outline-none focus:border-white focus-visible:ring-2 focus-visible:ring-white transition-colors h-24 resize-none"
              placeholder="Product details..."
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs text-gray-400 uppercase font-bold">Product Image</label>
            <div className="space-y-2">
              <input 
                type="file"
                accept="image/*"
                onChange={e => handleFileUpload(e, 'image')}
                className="hidden"
                id="image-upload"
              />
              <label 
                htmlFor="image-upload"
                className={cn(
                  "w-full bg-black border border-white/10 rounded-xl px-4 py-6 flex flex-col items-center justify-center gap-3 cursor-pointer hover:border-white/30 transition-all group relative overflow-hidden",
                  formData.image && "border-green-500/50 bg-green-500/5"
                )}
              >
                {uploading === 'image' && (
                  <div 
                    className="absolute bottom-0 left-0 h-1 bg-white transition-all duration-300" 
                    style={{ width: `${uploadProgress}%` }}
                  />
                )}
                {uploading === 'image' ? (
                  <div className="text-2xl font-black italic">{uploadProgress}%</div>
                ) : formData.image ? (
                  <div className="relative w-full h-full">
                    <img src={formData.image} alt="Preview" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                    <div className="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                      <Edit2 className="w-6 h-6 text-white" />
                    </div>
                  </div>
                ) : (
                  <Plus className="w-8 h-8 text-gray-500 group-hover:text-white transition-colors" />
                )}
                {!formData.image && (
                  <span className="text-sm font-bold tracking-widest">
                    {uploading === 'image' ? 'UPLOADING...' : 'UPLOAD IMAGE'}
                  </span>
                )}
              </label>
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs text-gray-400 uppercase font-bold">Product Video (Optional)</label>
            <div className="space-y-2">
              <input 
                type="file"
                accept="video/*"
                onChange={e => handleFileUpload(e, 'video')}
                className="hidden"
                id="video-upload"
              />
              <label 
                htmlFor="video-upload"
                className={cn(
                  "w-full bg-black border border-white/10 rounded-xl px-4 py-6 flex flex-col items-center justify-center gap-3 cursor-pointer hover:border-white/30 transition-all group relative overflow-hidden",
                  formData.video && "border-green-500/50 bg-green-500/5"
                )}
              >
                {uploading === 'video' && (
                  <div 
                    className="absolute bottom-0 left-0 h-1 bg-white transition-all duration-300" 
                    style={{ width: `${uploadProgress}%` }}
                  />
                )}
                {uploading === 'video' ? (
                  <div className="text-2xl font-black italic">{uploadProgress}%</div>
                ) : formData.video ? (
                  <div className="relative w-full h-full">
                    <video src={formData.video} className="w-full h-full object-cover" />
                    <div className="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                      <Edit2 className="w-6 h-6 text-white" />
                    </div>
                  </div>
                ) : (
                  <Plus className="w-8 h-8 text-gray-500 group-hover:text-white transition-colors" />
                )}
                {!formData.video && (
                  <span className="text-sm font-bold tracking-widest">
                    {uploading === 'video' ? 'UPLOADING...' : 'UPLOAD VIDEO'}
                  </span>
                )}
              </label>
            </div>
          </div>

          {uploadError && <p className="text-xs text-red-500" role="alert">{uploadError}</p>}
          <div className="flex items-center gap-3 py-2">
            <input 
              type="checkbox"
              id="featured"
              checked={formData.featured}
              onChange={e => setFormData({...formData, featured: e.target.checked})}
              className="w-5 h-5 rounded bg-black border-white/10 text-white focus:ring-0 focus-visible:ring-2 focus-visible:ring-white"
            />
            <label htmlFor="featured" className="text-sm font-medium">Feature in slider</label>
          </div>
          <div className="flex gap-3 pt-4">
            <button 
              type="button"
              onClick={onClose}
              className="flex-1 bg-white/5 hover:bg-white/10 py-3 rounded-xl font-bold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              Cancel
            </button>
            <button 
              type="submit"
              className="flex-1 bg-white text-black py-3 rounded-xl font-bold hover:bg-gray-200 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              {product ? 'Save Changes' : 'Add Product'}
            </button>
          </div>
        </form>
      </motion.div>
    </div>
  );
}

function OrderHistoryView({ user }: { user: FirebaseUser | null }) {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const { formatPrice } = useCurrency();

  useEffect(() => {
    if (!user) return;
    const q = query(collection(db, 'orders'), where('userId', '==', user.uid), orderBy('createdAt', 'desc'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      setOrders(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Order)));
      setLoading(false);
    }, (error) => {
      console.error("Error fetching orders:", error);
      setLoading(false);
    });
    return () => unsubscribe();
  }, [user]);

  if (!user) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center space-y-4 px-4 text-center">
        <ShoppingBag className="w-16 h-16 text-gray-700" />
        <h2 className="text-2xl font-bold">Please login to view your orders</h2>
        <p className="text-gray-400 max-w-md">You need to be authenticated to access your order history.</p>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-12">
      <div className="space-y-2">
        <h2 className="text-4xl font-black tracking-tighter uppercase">Order History</h2>
        <p className="text-gray-500">View and track your past purchases from Emvogue.</p>
      </div>

      {loading ? (
        <div className="flex justify-center py-20">
          <div className="w-8 h-8 border-4 border-white/10 border-t-white rounded-full animate-spin" />
        </div>
      ) : orders.length === 0 ? (
        <div className="text-center py-20 bg-zinc-900/50 rounded-3xl border border-white/5">
          <ShoppingBag className="w-12 h-12 mx-auto text-gray-700 mb-4" />
          <p className="text-gray-500">You haven't placed any orders yet.</p>
        </div>
      ) : (
        <div className="space-y-6">
          {orders.map(order => (
            <div key={order.id} className="bg-zinc-900 rounded-2xl border border-white/5 overflow-hidden">
              <div className="p-6 border-b border-white/5 flex flex-wrap justify-between items-center gap-4 bg-white/5">
                <div className="space-y-1">
                  <p className="text-[10px] font-bold text-gray-500 uppercase tracking-widest">Order ID</p>
                  <p className="text-sm font-black tracking-widest uppercase">{order.id.slice(0, 8)}</p>
                </div>
                <div className="space-y-1">
                  <p className="text-[10px] font-bold text-gray-500 uppercase tracking-widest">Date</p>
                  <p className="text-sm font-bold">
                    {order.createdAt?.toDate ? order.createdAt.toDate().toLocaleDateString() : 'Recent'}
                  </p>
                </div>
                <div className="space-y-1">
                  <p className="text-[10px] font-bold text-gray-500 uppercase tracking-widest">Status</p>
                  <span className={cn(
                    "text-[10px] font-bold px-2 py-0.5 rounded uppercase",
                    order.status === 'completed' ? "bg-green-500/10 text-green-500" : "bg-yellow-500/10 text-yellow-500"
                  )}>
                    {order.status}
                  </span>
                </div>
                <div className="space-y-1 text-right">
                  <p className="text-[10px] font-bold text-gray-500 uppercase tracking-widest">Total</p>
                  <p className="text-lg font-black">{formatPrice(order.total)}</p>
                </div>
              </div>
              <div className="p-6 space-y-4">
                {order.items.map((item, idx) => (
                  <div key={idx} className="flex items-center gap-4">
                    <img src={item.image} alt={item.name} className="w-12 h-16 object-cover rounded bg-black" referrerPolicy="no-referrer" />
                    <div className="flex-1">
                      <h4 className="text-sm font-bold">{item.name}</h4>
                      <p className="text-xs text-gray-500">Qty: {item.quantity} • {formatPrice(item.price)}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function WhatsAppWidget() {
  return (
    <motion.a
      href={WHATSAPP_LINK}
      target="_blank"
      rel="noopener noreferrer"
      initial={{ opacity: 0, scale: 0.8, y: 20 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      whileHover={{ scale: 1.1 }}
      whileTap={{ scale: 0.9 }}
      className="fixed bottom-8 right-8 z-[100] bg-[#25D366] text-white p-4 rounded-full shadow-2xl flex items-center justify-center group"
      aria-label="Contact us on WhatsApp"
    >
      <MessageCircle className="w-8 h-8" />
      <span className="max-w-0 overflow-hidden group-hover:max-w-xs group-hover:ml-3 transition-all duration-500 font-bold whitespace-nowrap">
        CHAT WITH US
      </span>
    </motion.a>
  );
}

function Footer() {
  return (
    <footer className="bg-zinc-950 border-t border-white/5 py-12">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-12">
          <div className="space-y-4">
            <h4 className="text-2xl font-bold tracking-tighter">EMVOGUE</h4>
            <p className="text-gray-500 text-sm">Bold. Urban. Unisex. Defining the future of street fashion.</p>
          </div>
          <div>
            <h5 className="font-bold mb-4 text-sm uppercase tracking-widest">Shop</h5>
            <ul className="space-y-2 text-sm text-gray-500">
              {CATEGORIES.map(cat => (
                <li key={cat}>
                  <a href={`#${cat.toLowerCase().replace(' ', '-')}`} className="hover:text-white transition-colors">
                    {cat}
                  </a>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h5 className="font-bold mb-4 text-sm uppercase tracking-widest">Support</h5>
            <ul className="space-y-2 text-sm text-gray-500">
              <li><a href="#" className="hover:text-white">Shipping</a></li>
              <li><a href="#" className="hover:text-white">Returns</a></li>
              <li><a href="#" className="hover:text-white">Contact</a></li>
            </ul>
          </div>
          <div className="space-y-4">
            <h5 className="font-bold text-sm uppercase tracking-widest">Follow Us</h5>
            <div className="flex gap-4">
              <Instagram className="w-5 h-5 text-gray-500 hover:text-white cursor-pointer" aria-label="Instagram" role="img" />
              <Twitter className="w-5 h-5 text-gray-500 hover:text-white cursor-pointer" aria-label="Twitter" role="img" />
              <Facebook className="w-5 h-5 text-gray-500 hover:text-white cursor-pointer" aria-label="Facebook" role="img" />
            </div>
          </div>
        </div>
        <div className="mt-12 pt-8 border-t border-white/5 text-center text-gray-600 text-xs">
          © {new Date().getFullYear()} EMVOGUE. All rights reserved.
        </div>
      </div>
    </footer>
  );
}
