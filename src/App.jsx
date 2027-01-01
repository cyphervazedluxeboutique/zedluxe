import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  ShoppingBag,
  Search,
  MessageCircle,
  X,
  Plus,
  Minus,
  Upload,
  CheckCircle2,
  Truck,
  Package,
  HelpCircle,
  MapPin,
  Send,
  Image as ImageIcon,
  ArrowLeft,
  AlertCircle,
  Copy,
  Check,
  Settings,
  Lock,
  ShieldAlert,
  Loader2,
  RotateCcw,
  Info,
  AlertTriangle,
  LogOut
} from 'lucide-react';

// ================= SECURITY & VALIDATION UTILITIES =================

// Client-side input sanitization: strips HTML tags, script patterns, and control chars
const sanitizeInput = (value, maxLength = 500) => {
  if (typeof value !== 'string') return '';
  return value
    .replace(/<[^>]*>?/gm, '') // Strip HTML tags
    .replace(/[\u0000-\u001F\u007F]/g, ' ') // Control characters become spaces
    .trim()
    .slice(0, maxLength);
};

// Safe URL validator (only allows https, http, or data:image/* base64)
const isSafeImageUrl = (url) => {
  if (!url || typeof url !== 'string') return false;
  if (url.startsWith('data:image/jpeg;base64,') || url.startsWith('data:image/png;base64,') || url.startsWith('data:image/webp;base64,')) {
    return true;
  }
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
};

// Strict file upload validator for Proof of Payment & Product Images
const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const ALLOWED_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp'];
const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5MB

const validateImageFile = (file) => {
  if (!file) {
    return { valid: false, error: 'No file selected.' };
  }
  const fileName = (file.name || '').toLowerCase();
  const hasValidExt = ALLOWED_EXTENSIONS.some((ext) => fileName.endsWith(ext));
  if (!ALLOWED_MIME_TYPES.includes(file.type) || !hasValidExt) {
    return {
      valid: false,
      error: 'Invalid file format. Please upload a JPG, PNG, or WebP image.'
    };
  }
  if (file.size > MAX_FILE_SIZE_BYTES) {
    return {
      valid: false,
      error: 'File is too large. Maximum allowed size is 5MB.'
    };
  }
  return { valid: true, error: null };
};

// Zambian phone validator & normalizer (+260 followed by 9 digits starting with 9 or 7, or local 09/07)
const normalizeZambianPhone = (raw) => {
  const cleaned = (raw || '').replace(/[\s\-()]/g, '');
  const localMatch = cleaned.match(/^0([79]\d{8})$/);
  if (localMatch) {
    return { valid: true, normalized: `+260${localMatch[1]}` };
  }
  const intlMatch = cleaned.match(/^\+260([79]\d{8})$/);
  if (intlMatch) {
    return { valid: true, normalized: `+260${intlMatch[1]}` };
  }
  const rawIntlMatch = cleaned.match(/^260([79]\d{8})$/);
  if (rawIntlMatch) {
    return { valid: true, normalized: `+260${rawIntlMatch[1]}` };
  }
  return {
    valid: false,
    error: 'Enter a valid Zambian number (e.g., +260 97 123 4567 or 096 123 4567).'
  };
};

// Safe localStorage wrapper with try/catch
const safeStorage = {
  get: (key, fallback) => {
    try {
      const item = window.localStorage.getItem(key);
      return item ? JSON.parse(item) : fallback;
    } catch {
      return fallback;
    }
  },
  set: (key, value) => {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  }
};

// Generate an idempotency/CSRF-style token
const generateToken = () => {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `tok-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
};

const MOTION_CSS = `
@keyframes zl-fade { from { opacity: 0 } }
@keyframes zl-rise { from { opacity: 0; transform: translateY(18px) } }
@keyframes zl-up { from { transform: translateY(100%) } }
@keyframes zl-side { from { transform: translateX(100%) } }
@keyframes zl-pop { from { opacity: 0; transform: translateY(12px) scale(.95) } }
@keyframes zl-bump { 50% { transform: scale(1.4) } }
@keyframes zl-zoom { from { transform: scale(1.12) } }
.zl-fade { animation: zl-fade .2s ease-out }
.zl-rise, .zl-card { animation: zl-rise .5s cubic-bezier(.2,.7,.2,1) backwards }
.zl-sheet { animation: zl-up .35s cubic-bezier(.2,.8,.2,1) }
.zl-drawer { animation: zl-side .35s cubic-bezier(.2,.8,.2,1) }
.zl-pop, .zl-toast { animation: zl-pop .25s ease-out }
.zl-bump { animation: zl-bump .35s ease }
.zl-zoom { animation: zl-zoom 1.8s ease-out }
@media (min-width: 640px) { .zl-sheet { animation-name: zl-pop } }
@media (max-width: 639px) { input, select, textarea { font-size: 16px !important } }
button { transition: scale .12s }
button:active { scale: .96 }
.zl-safe { margin-bottom: env(safe-area-inset-bottom) }
@media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation: none !important; transition: none !important; scroll-behavior: auto !important } }
`;

// ================= ERROR BOUNDARY =================

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      errorMessage: error?.message || 'An unexpected error occurred.'
    };
  }

  componentDidCatch(error, errorInfo) {
    // Log safely in development without exposing sensitive data in UI
    console.error('ZedLuxe ErrorBoundary caught:', error, errorInfo);
  }

  handleReload = () => {
    this.setState({ hasError: false, errorMessage: '' });
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#FAF9F6] flex items-center justify-center p-6">
          <div className="bg-white max-w-md w-full rounded-3xl border border-neutral-200 shadow-lg p-8 text-center">
            <div className="w-14 h-14 rounded-full bg-red-50 text-red-600 flex items-center justify-center mx-auto mb-4">
              <ShieldAlert className="w-7 h-7" />
            </div>
            <h1 className="font-serif text-2xl font-semibold text-neutral-900 mb-2">
              Something went wrong
            </h1>
            <p className="text-sm text-neutral-600 mb-6">
              We encountered an unexpected display error. Your cart and saved orders
              are safe—please refresh to continue shopping.
            </p>
            <button
              onClick={this.handleReload}
              className="w-full py-3 rounded-full bg-neutral-900 text-white text-sm font-semibold hover:bg-neutral-800 transition-colors flex items-center justify-center gap-2"
            >
              <RotateCcw className="w-4 h-4" />
              Reload ZedLuxe Boutique
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

// ================= CONSTANTS & INITIAL DATA =================

const CONFIG = { mtn: '0962907838', airtel: '0972175563', email: 'zedluxeboutique@gmail.com' };
const PAY_TO = [
  ['MTN', '0962907838', 'Phiri Enoch'],
  ['MTN', '0963338538', 'Enoch Phiri'],
  ['Airtel', '0972175563', 'Enock Phiri']
];
const api = async (url, data) => {
  const res = await fetch(url, data === undefined ? undefined : data instanceof FormData
    ? { method: 'POST', body: data }
    : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || 'Something went wrong. Please try again.');
  return json;
};
const chatId = (() => {
  try {
    let id = localStorage.getItem('zl_chat');
    if (!id) {
      id = Array.from(crypto.getRandomValues(new Uint32Array(5)), (n) => n.toString(36)).join('').padEnd(24, '0');
      localStorage.setItem('zl_chat', id);
    }
    return id;
  } catch { return Array.from(crypto.getRandomValues(new Uint32Array(5)), (n) => n.toString(36)).join('').padEnd(24, '0'); }
})();

const INITIAL_PRODUCTS = [
  {
    id: 'prod-1',
    name: 'Nike Air Force 1 Low "Triple White"',
    category: 'Shoes',
    price: 1850,
    sizes: ['UK 6', 'UK 7', 'UK 8', 'UK 9', 'UK 10'],
    description:
      'Authentic crisp white leather sneakers with classic Air cushioning. Perfect for everyday Lusaka street style or smart-casual outings.',
    image:
      'https://images.unsplash.com/photo-1595950653106-6c9ebd614d3a?auto=format&fit=crop&w=800&q=80',
    badge: 'Bestseller'
  },
  {
    id: 'prod-2',
    name: 'Zara Oversized Linen Blazer',
    category: 'Clothing',
    price: 1450,
    sizes: ['XS', 'S', 'M', 'L', 'XL'],
    description:
      'Breathable cream linen-blend tailored blazer. Lightweight enough for warm Zambian afternoons while keeping a sharp, executive silhouette.',
    image:
      'https://images.unsplash.com/photo-1591047139829-d91aecb6caea?auto=format&fit=crop&w=800&q=80',
    badge: 'New Arrival'
  },
  {
    id: 'prod-3',
    name: 'Adidas Originals Essential Hoodie',
    category: 'Clothing',
    price: 1150,
    sizes: ['S', 'M', 'L', 'XL'],
    description:
      'Heavyweight cotton-fleece hoodie in muted charcoal. Ideal for cool evenings in Ndola, Kitwe, or Lusaka.',
    image:
      'https://images.unsplash.com/photo-1556821840-3a63f95609a7?auto=format&fit=crop&w=800&q=80',
    badge: ''
  },
  {
    id: 'prod-4',
    name: 'Michael Kors Structured Crossbody Bag',
    category: 'Accessories',
    price: 2200,
    sizes: ['One Size'],
    description:
      'Genuine pebbled leather crossbody bag with gold-tone hardware and adjustable strap. Fits phone, wallet, and essentials effortlessly.',
    image:
      'https://images.unsplash.com/photo-1584917865442-de89df76afd3?auto=format&fit=crop&w=800&q=80',
    badge: 'Limited'
  },
  {
    id: 'prod-5',
    name: 'Classic Aviator Polarized Sunglasses',
    category: 'Accessories',
    price: 480,
    sizes: ['One Size'],
    description:
      'UV400 polarized lenses set in a sleek brushed gold frame. Comes with a hard protective case and cleaning cloth.',
    image:
      'https://images.unsplash.com/photo-1511499767150-a48a237f0083?auto=format&fit=crop&w=800&q=80',
    badge: ''
  },
  {
    id: 'prod-6',
    name: 'Chelsea Suede Ankle Boots',
    category: 'Shoes',
    price: 1680,
    sizes: ['UK 7', 'UK 8', 'UK 9', 'UK 10'],
    description:
      'Rich espresso suede boots with durable rubber soles and elastic side gussets. Versatile for both formal and weekend wear.',
    image:
      'https://images.unsplash.com/photo-1638247025967-b4e38f787b76?auto=format&fit=crop&w=800&q=80',
    badge: 'Trending'
  }
];

const INITIAL_ORDERS = [];

const ZAMBIAN_CITIES = [
  'Lusaka',
  'Kitwe',
  'Ndola',
  'Livingstone',
  'Kabwe',
  'Chingola',
  'Mufulira',
  'Chipata'
];

const ORDER_STATUSES = [
  'Pending Verification',
  'Confirmed',
  'Out for Delivery',
  'Delivered'
];

const CATEGORIES = ['All', 'Clothing', 'Shoes', 'Accessories'];

const formatZMW = (amount) => {
  const num = Number(amount);
  if (Number.isNaN(num)) return 'K 0';
  return `K ${num.toLocaleString('en-ZM')}`;
};

// ================= MAIN BOUTIQUE APPLICATION =================

function ZedLuxeApp() {
  // Navigation & View state
  const [activeView, setActiveView] = useState('shop'); // 'shop' | 'track' | 'admin' | 'confirmation'

  // Persistent state with safe localStorage reads
  const [products, setProducts] = useState(INITIAL_PRODUCTS);
  const [orders, setOrders] = useState(() =>
    safeStorage.get('zedluxe_orders', INITIAL_ORDERS)
  );
  const [cart, setCart] = useState(() => safeStorage.get('zedluxe_cart', []));

  useEffect(() => {
    safeStorage.set('zedluxe_products', products);
  }, [products]);
  useEffect(() => {
    safeStorage.set('zedluxe_orders', orders);
  }, [orders]);
  useEffect(() => {
    safeStorage.set('zedluxe_cart', cart);
  }, [cart]);

  // Toast Notification Queue
  const [toasts, setToasts] = useState([]);
  const addToast = useCallback((message, type = 'info') => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  }, []);

  const dismissToast = (id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  // Filter & Search state
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');

  // Product detail modal state
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [selectedSize, setSelectedSize] = useState('');

  // Cart & Checkout state
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [checkoutStep, setCheckoutStep] = useState('cart'); // 'cart' | 'details'
  const [checkoutForm, setCheckoutForm] = useState({
    customerName: '',
    phone: '+260 ',
    city: 'Lusaka',
    directions: '',
    paymentMethod: 'MTN MoMo'
  });
  const [checkoutErrors, setCheckoutErrors] = useState({});
  const [isSubmittingOrder, setIsSubmittingOrder] = useState(false);
  const [idempotencyToken, setIdempotencyToken] = useState(() => generateToken());
  const usedTokensRef = useRef(new Set());

  const [currentOrder, setCurrentOrder] = useState(() => safeStorage.get('zl_order', null));
  useEffect(() => { safeStorage.set('zl_order', currentOrder); }, [currentOrder]);
  const [copiedText, setCopiedText] = useState('');

  // Proof of Payment upload state
  const proofInputRef = useRef(null);
  const [isUploadingProof, setIsUploadingProof] = useState(false);

  // Order Tracking state
  const [trackInput, setTrackInput] = useState('');
  const [trackedOrder, setTrackedOrder] = useState(orders[0] || null);

  // Payment Troubleshooting Modal
  const [isHelpOpen, setIsHelpOpen] = useState(false);

  // Live Chat & Negotiation Widget state
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [messages, setMessages] = useState([
    {
      id: 1,
      sender: 'seller',
      text: 'Ask about sizing or delivery, or make an offer. We reply right here.',
      time: 'Just now'
    }
  ]);
  const chatEndRef = useRef(null);

  // Seller Portal Auth Gate & Rate Limiting
  const [isSellerAuthenticated, setIsSellerAuthenticated] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [lockoutSeconds, setLockoutSeconds] = useState(0);

  // Seller Portal (Add Product) state
  const [newProduct, setNewProduct] = useState({
    name: '',
    category: 'Clothing',
    price: '',
    sizes: 'S, M, L, XL',
    description: '',
    image: '',
    badge: 'New'
  });
  const [isProcessingAdminImage, setIsProcessingAdminImage] = useState(false);

  // Countdown timer for Seller Portal brute-force lockout
  useEffect(() => {
    if (lockoutSeconds <= 0) return;
    const timer = setInterval(() => {
      setLockoutSeconds((prev) => {
        if (prev <= 1) {
          setPinError('');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [lockoutSeconds]);

  // Global Escape key handler to close active modals/drawers
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (selectedProduct) setSelectedProduct(null);
        else if (isHelpOpen) setIsHelpOpen(false);
        else if (isCartOpen) setIsCartOpen(false);
        else if (isChatOpen) setIsChatOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedProduct, isHelpOpen, isCartOpen, isChatOpen]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isChatOpen]);

  // Filtered products
  const sanitizedSearch = sanitizeInput(searchQuery, 100).toLowerCase();
  const filteredProducts = products.filter((p) => {
    const matchesCat = selectedCategory === 'All' || p.category === selectedCategory;
    const matchesSearch =
      !sanitizedSearch ||
      p.name.toLowerCase().includes(sanitizedSearch) ||
      p.description.toLowerCase().includes(sanitizedSearch) ||
      p.category.toLowerCase().includes(sanitizedSearch);
    return matchesCat && matchesSearch;
  });

  // Cart calculations
  const cartCount = cart.reduce((sum, item) => sum + item.qty, 0);
  const cartTotal = cart.reduce((sum, item) => sum + item.price * item.qty, 0);

  // Handlers
  const [fees, setFees] = useState({});
  const deliveryFee = fees[checkoutForm.city];

  const openProductModal = (product) => {
    setSelectedProduct(product);
    setSelectedSize(product.sizes.find((z) => !product.out?.includes(z)) || '');
  };

  useEffect(() => {
    const load = () => api('/api/products').then((list) => {
      setProducts(list);
      setCart((c) => c.filter((i) => list.some((x) => x.id === i.id)));
    }).catch(() => {});
    load();
    api('/api/fees').then(setFees).catch(() => {});
    window.addEventListener('focus', load);
    return () => window.removeEventListener('focus', load);
  }, [checkoutStep]);

  // wholesale price applies once enough pieces of one product (any size) are in the bag
  useEffect(() => {
    setCart((c) => {
      let changed = false;
      const next = c.map((i) => {
        const p = products.find((x) => x.id === i.id);
        if (!p) return i;
        const count = c.reduce((a, x) => a + (x.id === i.id ? x.qty : 0), 0);
        const price = p.wholesale > 0 && p.minqty > 1 && count >= p.minqty ? p.wholesale : p.price;
        if (price === i.price) return i;
        changed = true;
        return { ...i, price };
      });
      return changed ? next : c;
    });
  }, [cart, products]);

  const addToCart = (product, size) => {
    setCart((prev) => {
      const existingIndex = prev.findIndex(
        (i) => i.id === product.id && i.size === size
      );
      if (existingIndex > -1) {
        const updated = [...prev];
        updated[existingIndex] = { ...updated[existingIndex], qty: updated[existingIndex].qty + 1 };
        return updated;
      }
      return [
        ...prev,
        {
          id: product.id,
          name: product.name,
          price: product.price,
          image: product.image,
          size,
          qty: 1
        }
      ];
    });
    setSelectedProduct(null);
    setIsCartOpen(true);
    setCheckoutStep('cart');
    setCheckoutErrors({});
    addToast(`Added ${product.name} (${size}) to your bag.`, 'success');
  };

  const updateCartQty = (id, size, delta) => {
    setCart((prev) =>
      prev
        .map((item) =>
          item.id === id && item.size === size
            ? { ...item, qty: Math.max(0, item.qty + delta) }
            : item
        )
        .filter((item) => item.qty > 0)
    );
  };

  const handleCopy = async (text, label) => {
    try {
      await navigator.clipboard?.writeText(text);
      setCopiedText(label);
      addToast('Copied to clipboard.', 'success');
      setTimeout(() => setCopiedText(''), 2000);
    } catch {
      addToast('Could not copy automatically. Please select and copy manually.', 'warning');
    }
  };

  // Validate Checkout Form fields
  const validateCheckoutForm = () => {
    const errors = {};
    const cleanName = sanitizeInput(checkoutForm.customerName, 80);
    if (cleanName.length < 2 || !/^[\p{L}\s.'-]+$/u.test(cleanName)) {
      errors.customerName =
        'Please enter your full name (at least 2 letters, no special symbols).';
    }

    const phoneResult = normalizeZambianPhone(checkoutForm.phone);
    if (!phoneResult.valid) {
      errors.phone = phoneResult.error;
    }

    if (!ZAMBIAN_CITIES.includes(checkoutForm.city)) {
      errors.city = 'Please select a valid Zambian city or town.';
    }

    const cleanDirections = sanitizeInput(checkoutForm.directions, 300);
    if (cleanDirections.length < 8) {
      errors.directions =
        'Please provide clear landmarks (at least 8 characters) so our courier can find you.';
    }

    if (!['MTN MoMo', 'Airtel Money'].includes(checkoutForm.paymentMethod)) {
      errors.paymentMethod = 'Please choose MTN MoMo or Airtel Money.';
    }

    setCheckoutErrors(errors);
    return {
      isValid: Object.keys(errors).length === 0,
      cleanName,
      normalizedPhone: phoneResult.normalized || checkoutForm.phone,
      cleanDirections
    };
  };

  const handlePlaceOrder = (e) => {
    e.preventDefault();
    if (isSubmittingOrder) return;

    // Idempotency / duplicate-submission guard
    if (usedTokensRef.current.has(idempotencyToken)) {
      addToast('This order was already submitted. Checking status...', 'warning');
      return;
    }

    if (cart.length === 0) {
      addToast('Your bag is empty. Add an item before checking out.', 'error');
      return;
    }

    const validation = validateCheckoutForm();
    if (!validation.isValid) {
      addToast('Please fix the highlighted checkout fields.', 'error');
      return;
    }

    setIsSubmittingOrder(true);
    usedTokensRef.current.add(idempotencyToken);

    api('/api/orders', {
      customerName: validation.cleanName,
      phone: validation.normalizedPhone,
      city: checkoutForm.city,
      directions: validation.cleanDirections,
      paymentMethod: checkoutForm.paymentMethod,
      items: cart.map((i) => ({ id: i.id, size: i.size, qty: i.qty }))
    })
      .then((order) => {
        setCurrentOrder(order);
        setCart([]);
        setIsCartOpen(false);
        setCheckoutStep('cart');
        setCheckoutErrors({});
        setIdempotencyToken(generateToken());
        setActiveView('confirmation');
        window.scrollTo({ top: 0, behavior: 'smooth' });
      })
      .catch((err) => {
        usedTokensRef.current.delete(idempotencyToken);
        addToast(err.message, 'error');
      })
      .finally(() => setIsSubmittingOrder(false));
  };

  const handleProofUpload = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !currentOrder) return;
    const check = validateImageFile(file);
    if (!check.valid) return addToast(check.error, 'error');
    setIsUploadingProof(true);
    createImageBitmap(file)
      .then((bmp) => {
        const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
        const c = Object.assign(document.createElement('canvas'), { width: bmp.width * k, height: bmp.height * k });
        c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
        return new Promise((done) => c.toBlob(done, 'image/jpeg', 0.85));
      })
      .then((blob) => {
        const form = new FormData();
        form.append('file', blob, 'proof.jpg');
        form.append('key', currentOrder.key);
        return api(`/api/orders/${currentOrder.id}/proof`, form);
      })
      .then(() => setCurrentOrder((o) => ({ ...o, proofUrl: true })))
      .then(() => addToast('Screenshot sent. We are checking your payment.', 'success'))
      .catch((err) => addToast(err.message, 'error'))
      .finally(() => setIsUploadingProof(false));
  };

  const showChat = (list) => setMessages((prev) => [prev[0], ...list]);

  // chat sync: fast while open, slower in the background so replies raise an alert
  const [unread, setUnread] = useState(0);
  const [hasChatted, setHasChatted] = useState(() => safeStorage.get('zl_chatted', false));
  const alertedRef = useRef('');
  useEffect(() => {
    if (!isChatOpen && !hasChatted) return;
    const load = () => api(`/api/chat/${chatId}`).then((list) => {
      showChat(list);
      const replies = list.filter((m) => m.sender === 'seller');
      const newest = replies.length ? replies[replies.length - 1].id : '';
      if (isChatOpen) {
        safeStorage.set('zl_seen', newest);
        alertedRef.current = newest;
        return setUnread(0);
      }
      const seen = safeStorage.get('zl_seen', '');
      setUnread(replies.filter((m) => m.id > seen).length);
      if (newest > seen && newest !== alertedRef.current) {
        alertedRef.current = newest;
        addToast('New reply from the seller. Open the chat to read it.', 'success');
      }
    }).catch(() => {});
    load();
    const t = setInterval(load, isChatOpen ? 5000 : 15000);
    return () => clearInterval(t);
  }, [isChatOpen, hasChatted]);

  useEffect(() => {
    document.title = unread ? `(${unread}) New reply - ZedLuxe Boutique` : 'ZedLuxe Boutique';
  }, [unread]);

  useEffect(() => {
    if (activeView !== 'confirmation' || !currentOrder?.key) return;
    const t = setInterval(() => fetch(`/api/orders/${currentOrder.id}`, { headers: { 'X-Order-Key': currentOrder.key } })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(({ status }) => setCurrentOrder((o) => ({ ...o, status }))).catch(() => {}), 10000);
    return () => clearInterval(t);
  }, [activeView, currentOrder?.id]);

  useEffect(() => {
    if (checkoutStep === 'details' && cart.length) api('/api/checkout', { items: cart }).catch(() => {});
  }, [checkoutStep]);

  const openNegotiation = (product) => {
    const suggestedOffer = Math.round(product.price * 0.9);
    setSelectedProduct(null);
    setIsChatOpen(true);
    setChatInput(
      `Hi! I'm interested in the ${product.name} (listed at ${formatZMW(
        product.price
      )}). Would you accept ${formatZMW(suggestedOffer)}?`
    );
  };

  const resetFilters = () => {
    setSelectedCategory('All');
    setSearchQuery('');
  };

  const handleSendMessage = (e) => {
    e?.preventDefault();
    const cleaned = sanitizeInput(chatInput, 350);
    if (!cleaned) return;
    setChatInput('');
    api(`/api/chat/${chatId}`, { text: cleaned }).then((list) => {
      showChat(list);
      setHasChatted(true);
      safeStorage.set('zl_chatted', true);
    }).catch((err) => {
      setChatInput(cleaned);
      addToast(err.message, 'error');
    });
  };

  return (
    <div className="min-h-screen bg-[#FAF9F6] text-neutral-900 font-sans selection:bg-neutral-900 selection:text-white flex flex-col">
      <style>{MOTION_CSS}</style>
      {/* Inline Toast Notifications */}
      <div
        aria-live="polite"
        className="fixed top-4 right-4 z-[60] flex flex-col gap-2 w-[calc(100vw-2rem)] max-w-sm pointer-events-none"
      >
        {toasts.map((toast) => {
          const styles = {
            success: 'bg-emerald-900 text-white border-emerald-700',
            error: 'bg-red-900 text-white border-red-700',
            warning: 'bg-amber-100 text-amber-950 border-amber-300',
            info: 'bg-neutral-900 text-white border-neutral-700'
          };
          const icons = {
            success: <CheckCircle2 className="w-4 h-4 shrink-0" />,
            error: <AlertCircle className="w-4 h-4 shrink-0" />,
            warning: <AlertTriangle className="w-4 h-4 shrink-0" />,
            info: <Info className="w-4 h-4 shrink-0" />
          };
          return (
            <div
              key={toast.id}
              className={`zl-toast pointer-events-auto flex items-start gap-2.5 px-4 py-3 rounded-2xl border shadow-lg text-xs font-medium transition-all ${
                styles[toast.type] || styles.info
              }`}
            >
              {icons[toast.type] || icons.info}
              <span className="flex-1 leading-relaxed">{toast.message}</span>
              <button
                onClick={() => dismissToast(toast.id)}
                className="opacity-70 hover:opacity-100"
                aria-label="Dismiss notification"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })}
      </div>

      {/* Top Announcement Bar */}
      <div className="bg-neutral-900 text-neutral-100 text-xs py-2 px-4 text-center tracking-wide">
        <span>Fast delivery across Lusaka, Kitwe, Ndola &amp; Livingstone</span>
        <span className="hidden sm:inline mx-2 text-neutral-500">•</span>
        <span className="block sm:inline">Pay securely via MTN MoMo &amp; Airtel Money</span>
      </div>

      {/* Main Navigation Header */}
      <header className="sticky top-0 z-30 bg-[#FAF9F6]/90 backdrop-blur-md border-b border-neutral-200/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <button
            onClick={() => setActiveView('shop')}
            className="flex items-center gap-2 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-neutral-900 rounded-lg p-1"
          >
            <div className="w-8 h-8 rounded-full bg-neutral-900 text-white flex items-center justify-center font-serif font-bold text-sm tracking-tighter">
              ZL
            </div>
            <div>
              <span className="block font-serif text-lg font-semibold tracking-tight leading-none text-neutral-900">
                ZedLuxe
              </span>
              <span className="block text-[10px] uppercase tracking-[0.2em] text-neutral-500 leading-tight">
                Boutique
              </span>
            </div>
          </button>

          <nav className="hidden md:flex items-center gap-8 text-sm font-medium">
            <button
              onClick={() => setActiveView('shop')}
              className={`transition-colors ${
                activeView === 'shop'
                  ? 'text-neutral-900 font-semibold'
                  : 'text-neutral-500 hover:text-neutral-900'
              }`}
            >
              Shop All
            </button>
            
            <button
              onClick={() => setIsHelpOpen(true)}
              className="text-neutral-500 hover:text-neutral-900 transition-colors flex items-center gap-1"
            >
              <HelpCircle className="w-4 h-4" />
              Payment Help
            </button>
          </nav>

          <div className="flex items-center gap-2 sm:gap-3">
            
            <button
              onClick={() => setIsHelpOpen(true)}
              aria-label="Payment help"
              className="md:hidden p-2.5 rounded-full text-neutral-600 hover:bg-neutral-200/60"
            >
              <HelpCircle className="w-5 h-5" />
            </button>
            <button
              onClick={() => setIsCartOpen(true)}
              className="relative flex items-center gap-2 px-3.5 py-2 rounded-full bg-neutral-900 text-white text-sm font-medium hover:bg-neutral-800 transition-all shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-neutral-900"
            >
              <ShoppingBag className="w-4 h-4" />
              <span className="hidden sm:inline">Bag</span>
              {cartCount > 0 && (
                <span key={cartCount} className="zl-bump ml-0.5 bg-white text-neutral-900 text-[11px] font-bold w-5 h-5 rounded-full flex items-center justify-center">
                  {cartCount}
                </span>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1">
        {/* ================= SHOP VIEW ================= */}
        {activeView === 'shop' && currentOrder && (
          <button onClick={() => setActiveView('confirmation')} className="block mx-auto mt-3 text-sm underline">
            View order {currentOrder.id}
          </button>
        )}
        {activeView === 'shop' && (
          <div>
            {/* Hero Banner */}
            <section className="relative bg-neutral-900 text-white overflow-hidden">
              <div className="absolute inset-0 opacity-40">
                <img
                  src="https://images.unsplash.com/photo-1441984904996-e0b6ba687e04?auto=format&fit=crop&w=1600&q=80"
                  alt="ZedLuxe Boutique"
                  className="w-full h-full object-cover zl-zoom"
                />
              </div>
              <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-20">
                <span className="inline-block text-[11px] uppercase tracking-[0.25em] text-neutral-300 mb-3">
                  Curated Branded Fashion • Zambia
                </span>
                <h1 className="zl-rise font-serif text-3xl sm:text-5xl lg:text-6xl font-medium tracking-tight max-w-2xl leading-tight mb-4">
                  Elevated Style, Delivered to Your Doorstep.
                </h1>
                <p className="text-neutral-200 max-w-xl text-sm sm:text-base mb-6">
                  Shop authentic branded clothing, sneakers, and accessories priced in
                  Zambian Kwacha. Negotiate directly via chat and pay effortlessly with
                  MTN MoMo or Airtel Money.
                </p>
                <div className="flex flex-wrap gap-3">
                  <button
                    onClick={() => {
                      document
                        .getElementById('catalog-section')
                        ?.scrollIntoView({ behavior: 'smooth' });
                    }}
                    className="px-6 py-3 rounded-full bg-white text-neutral-900 text-sm font-semibold hover:bg-neutral-100 transition-colors"
                  >
                    Explore Collection
                  </button>
                  <button
                    onClick={() => setIsChatOpen(true)}
                    className="px-6 py-3 rounded-full bg-white/15 backdrop-blur border border-white/30 text-white text-sm font-medium hover:bg-white/25 transition-colors flex items-center gap-2"
                  >
                    <MessageCircle className="w-4 h-4" />
                    Chat with Seller
                  </button>
                </div>
              </div>
            </section>

            {/* Catalog Section */}
            <section
              id="catalog-section"
              className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10"
            >
              {/* Search & Category Filter Bar */}
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
                <div className="flex items-center gap-2 overflow-x-auto pb-1">
                  {['All', ...new Set(products.map((p) => p.category))].map((cat) => (
                    <button
                      key={cat}
                      onClick={() => setSelectedCategory(cat)}
                      className={`px-4 py-2 rounded-full text-sm font-medium whitespace-nowrap transition-all ${
                        selectedCategory === cat
                          ? 'bg-neutral-900 text-white shadow-sm'
                          : 'bg-white border border-neutral-200 text-neutral-600 hover:border-neutral-400'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>

                <div className="relative w-full md:w-72">
                  <Search className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search sneakers, blazers, bags..."
                    className="w-full pl-10 pr-8 py-2 rounded-full bg-white border border-neutral-200 text-sm focus:outline-none focus:ring-2 focus:ring-neutral-900/15 focus:border-neutral-400"
                  />
                  {searchQuery && (
                    <button
                      onClick={() => setSearchQuery('')}
                      aria-label="Clear search"
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-700"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Product Grid or Empty State */}
              {filteredProducts.length === 0 ? (
                <div className="text-center py-16 px-4 bg-white rounded-3xl border border-neutral-200">
                  <Search className="w-10 h-10 text-neutral-300 mx-auto mb-3" />
                  <h3 className="text-base font-semibold text-neutral-900 mb-1">
                    No matching products found
                  </h3>
                  <p className="text-neutral-500 text-sm mb-5">
                    Try adjusting your search term or switching categories.
                  </p>
                  <button
                    onClick={resetFilters}
                    className="px-5 py-2.5 rounded-full bg-neutral-900 text-white text-xs font-semibold hover:bg-neutral-800 transition-colors"
                  >
                    Reset Filters
                  </button>
                </div>
              ) : (
                <div key={selectedCategory} className="grid grid-cols-2 md:grid-cols-3 gap-3 sm:gap-6">
                  {filteredProducts.map((product, index) => (
                    <div
                      key={product.id}
                      onClick={() => openProductModal(product)}
                      style={{ animationDelay: `${Math.min(index, 8) * 70}ms` }}
                      className="zl-card group hover:-translate-y-1 bg-white rounded-2xl border border-neutral-200/80 overflow-hidden cursor-pointer hover:shadow-lg transition-all duration-300 flex flex-col"
                    >
                      <div className="relative aspect-[4/5] bg-neutral-100 overflow-hidden">
                        {(() => {
                          const pics = product.images || [product.image];
                          const shown = pics.slice(0, 3);
                          return (
                            <div className={`grid h-full gap-0.5 ${shown.length > 1 ? 'grid-cols-2' : ''} ${shown.length > 2 ? 'grid-rows-[3fr_2fr]' : ''}`}>
                              {shown.map((src, n) => (
                                <div key={src} className={`relative min-h-0 ${shown.length > 2 && n === 0 ? 'col-span-2' : ''}`}>
                                  <img src={src} alt={`${product.name} ${n + 1}`} loading="lazy" className="absolute inset-0 w-full h-full object-cover" />
                                  {n === 2 && pics.length > 3 && (
                                    <span className="absolute inset-0 flex items-center justify-center bg-black/55 text-white text-xl font-semibold">+{pics.length - 3}</span>
                                  )}
                                </div>
                              ))}
                            </div>
                          );
                        })()}
                        {product.sizes.every((z) => product.out?.includes(z)) && (
                          <span className="absolute inset-0 z-10 flex items-center justify-center bg-white/70 text-sm font-bold uppercase tracking-wider text-neutral-900">Sold out</span>
                        )}
                        {product.badge && (
                          <span className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-white/95 backdrop-blur text-[11px] font-semibold text-neutral-900 shadow-sm">
                            {product.badge}
                          </span>
                        )}
                      </div>
                      <div className="p-3.5 sm:p-4 flex-1 flex flex-col justify-between">
                        <div>
                          <p className="text-[11px] uppercase tracking-wider text-neutral-400 mb-1">
                            {product.category}
                          </p>
                          <h3 className="text-sm sm:text-base font-medium text-neutral-900 line-clamp-2 sm:line-clamp-1 group-hover:underline underline-offset-2">
                            {product.name}
                          </h3>
                        </div>
                        {product.wholesale > 0 && product.minqty > 1 && (
<p className="text-xs font-medium text-emerald-700 mt-1">{product.minqty}+ pieces: {formatZMW(product.wholesale)} each</p>
)}
<div className="mt-2.5 flex items-center justify-between gap-2">
                          <span className="text-sm sm:text-base font-semibold text-neutral-900">
                            {formatZMW(product.price)}
                          </span>
                          <span className="text-[11px] text-neutral-500 hidden sm:inline">
                            {product.sizes.length}{' '}
                            {product.sizes.length === 1 ? 'size' : 'sizes'}
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        {/* ================= ORDER CONFIRMATION & PROOF UPLOAD ================= */}
        {activeView === 'confirmation' && currentOrder && (
          <section className="zl-rise max-w-2xl mx-auto px-4 sm:px-6 py-10">
            <div className="bg-white rounded-3xl border border-neutral-200 shadow-sm p-6 sm:p-8">
              <div className="flex items-center gap-3 mb-6">
                <div className="w-12 h-12 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
                <div>
                  <h2 className="font-serif text-2xl font-semibold text-neutral-900">
                    One more step
                  </h2>
                  <p className="text-sm text-neutral-500">
                    Reference ID:{' '}
                    <span className="font-mono font-bold text-neutral-900">
                      {currentOrder.id}
                    </span>
                  </p>
                </div>
              </div>

              {!currentOrder.proofUrl && (
                <div className="mb-5 p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                  <p>
                    <strong>Action Required:</strong> Please complete your{' '}
                    {currentOrder.paymentMethod} transfer and upload the screenshot
                    below so we can confirm your order.
                  </p>
                </div>
              )}

              {/* Payment Instructions Box */}
              <div className="rounded-2xl border border-neutral-200 bg-neutral-50 p-5 mb-6">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
                    Payment Instructions
                  </span>
                  <span
                    className={`px-3 py-1 rounded-full text-xs font-bold ${
                      currentOrder.paymentMethod === 'MTN MoMo'
                        ? 'bg-[#FFCC00] text-neutral-900'
                        : 'bg-[#E60000] text-white'
                    }`}
                  >
                    {currentOrder.paymentMethod}
                  </span>
                </div>

                {currentOrder.deliveryFee > 0 && (
                  <p className="text-xs text-neutral-500 mb-1">Total includes {formatZMW(currentOrder.deliveryFee)} delivery.</p>
                )}
                <p className="text-sm text-neutral-700 mb-3">
                  Please send{' '}
                  <strong className="text-neutral-900">
                    {formatZMW(currentOrder.total)}
                  </strong>{' '}
                  to the merchant details below using{' '}
                  <strong>{currentOrder.paymentMethod}</strong>:
                </p>

                <div className="space-y-2 text-sm bg-white p-3.5 rounded-xl border border-neutral-200">
                  <div className="flex items-center justify-between">
                    <span className="text-neutral-500">Merchant Number</span>
                    <button
                      onClick={() =>
                        handleCopy(
                          currentOrder.paymentMethod === 'MTN MoMo'
                            ? CONFIG.mtn 
                            : CONFIG.airtel ,
                          'number'
                        )
                      }
                      className="font-mono font-semibold text-neutral-900 flex items-center gap-1.5 hover:text-neutral-600"
                    >
                      {currentOrder.paymentMethod === 'MTN MoMo'
                        ? CONFIG.mtn 
                        : CONFIG.airtel }
                      {copiedText === 'number' ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5 text-neutral-400" />
                      )}
                    </button>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-neutral-500">Merchant Name</span>
                    <span className="font-medium text-neutral-900">
                      {/airtel/i.test(currentOrder.paymentMethod) ? 'Enock Phiri' : 'Phiri Enoch'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-neutral-500">Reference</span>
                    <button
                      onClick={() => handleCopy(currentOrder.id, 'ref')}
                      className="font-mono font-semibold text-neutral-900 flex items-center gap-1.5"
                    >
                      {currentOrder.id}
                      {copiedText === 'ref' ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5 text-neutral-400" />
                      )}
                    </button>
                  </div>
                </div>
              </div>

              <div className="mb-6 space-y-3 text-sm">
                {PAY_TO.map(([net, num, name]) => (
                  <button key={num} onClick={() => handleCopy(num, net)} className="w-full flex justify-between p-3 rounded-xl border border-neutral-200">
                    <span>{net}: {name}</span><strong>{num}</strong>
                  </button>
                ))}
                <label className="block text-center py-3.5 rounded-full bg-emerald-700 text-white font-semibold cursor-pointer">
                  {isUploadingProof ? 'Sending…' : 'Upload payment screenshot'}
                  <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handleProofUpload} disabled={isUploadingProof} className="sr-only" />
                </label>
                <p className="text-center font-medium" aria-live="polite">Status: {currentOrder.status}</p>
              </div>

              <div className="flex flex-col sm:flex-row gap-3">
                
                <button
                  onClick={() => setIsHelpOpen(true)}
                  className="py-3 px-5 rounded-full border border-neutral-300 text-sm font-medium text-neutral-700 hover:bg-neutral-100 transition-colors flex items-center justify-center gap-1.5"
                >
                  <HelpCircle className="w-4 h-4" />
                  Need Help with Payment?
                </button>
              </div>
            </div>
          </section>
        )}

              </main>

      {/* ================= PRODUCT DETAIL MODAL ================= */}
      {selectedProduct && (
        <div
          onClick={() => setSelectedProduct(null)}
          className="zl-fade fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="zl-sheet bg-white w-full sm:max-w-3xl rounded-t-3xl sm:rounded-3xl overflow-y-auto sm:overflow-hidden shadow-2xl max-h-[92dvh] flex flex-col sm:flex-row relative"
          >
            <button
              onClick={() => setSelectedProduct(null)}
              aria-label="Close product details"
              className="absolute top-4 right-4 z-10 w-9 h-9 rounded-full bg-white/90 backdrop-blur text-neutral-800 flex items-center justify-center shadow hover:bg-white"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="relative shrink-0 h-[42dvh] sm:h-auto sm:min-h-[460px] sm:w-1/2 bg-neutral-100">
              <div key={selectedProduct.id} id="zl-gallery" className="absolute inset-0 flex overflow-x-auto snap-x snap-mandatory">
                {(selectedProduct.images || [selectedProduct.image]).map((src, n, all) => (
                  <div key={src} className="relative shrink-0 w-full h-full snap-center">
                    <img src={src} alt={`${selectedProduct.name} ${n + 1}`} loading="lazy" className="w-full h-full object-contain" />
                    <span className="absolute bottom-2 left-1/2 -translate-x-1/2 px-2 rounded-full bg-black/60 text-white text-xs">#{n + 1} of {all.length}</span>
                  </div>
                ))}
              </div>
              {selectedProduct.images?.length > 1 && [-1, 1].map((d) => (
                <button key={d} aria-label={d < 0 ? 'Previous photo' : 'Next photo'}
                  onClick={() => { const g = document.getElementById('zl-gallery'); g.scrollBy({ left: d * g.clientWidth, behavior: 'smooth' }); }}
                  className={`absolute top-1/2 ${d < 0 ? 'left-2' : 'right-2'} w-9 h-9 rounded-full bg-white/90 shadow text-lg`}>
                  {d < 0 ? '‹' : '›'}
                </button>
              ))}
            </div>

            <div className="shrink-0 sm:shrink sm:w-1/2 p-6 flex flex-col justify-between overflow-y-auto">
              <div>
                <p className="text-xs uppercase tracking-widest text-neutral-400 mb-1">
                  {selectedProduct.category}
                </p>
                <h2 className="font-serif text-2xl font-semibold text-neutral-900 mb-1">
                  {selectedProduct.name}
                </h2>
                <p className="text-xl font-bold text-neutral-900 mb-4">
                  {formatZMW(selectedProduct.price)}
                </p>
{selectedProduct.wholesale > 0 && selectedProduct.minqty > 1 && (
<p className="text-xs font-medium text-emerald-700 mt-1">{selectedProduct.minqty}+ pieces: {formatZMW(selectedProduct.wholesale)} each</p>
)}
                <p className="text-sm text-neutral-600 leading-relaxed mb-5">
                  {selectedProduct.description}
                </p>

                <div className="mb-6">
                  <span className="block text-xs font-semibold uppercase tracking-wider text-neutral-500 mb-2">
                    Select Size
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {selectedProduct.sizes.map((size) => (
                      <button
                        key={size}
                        disabled={selectedProduct.out?.includes(size)}
                        onClick={() => setSelectedSize(size)}
                        className={`disabled:opacity-40 disabled:line-through px-3.5 py-2 rounded-xl text-xs font-semibold border transition-all ${
                          selectedSize === size
                            ? 'bg-neutral-900 text-white border-neutral-900'
                            : 'bg-white text-neutral-700 border-neutral-200 hover:border-neutral-400'
                        }`}
                      >
                        {size}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="space-y-2.5">
                <button
                  onClick={() => addToCart(selectedProduct, selectedSize)}
                  disabled={!selectedSize}
                  className="w-full py-3.5 rounded-full bg-neutral-900 text-white text-sm font-semibold hover:bg-neutral-800 transition-colors disabled:opacity-50"
                >
                  {selectedSize ? `Add to Bag — ${formatZMW(selectedProduct.price)}` : 'Sold out'}
                </button>
                <button
                  onClick={() => openNegotiation(selectedProduct)}
                  className="w-full py-3 rounded-full border border-neutral-300 text-neutral-800 text-sm font-medium hover:bg-neutral-50 transition-colors flex items-center justify-center gap-2"
                >
                  <MessageCircle className="w-4 h-4" />
                  Negotiate Price
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================= CART & CHECKOUT DRAWER ================= */}
      {isCartOpen && (
        <div
          onClick={() => setIsCartOpen(false)}
          className="zl-fade fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex justify-end"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="zl-drawer bg-white w-full max-w-md h-full flex flex-col shadow-2xl"
          >
            <div className="px-6 py-4 border-b border-neutral-200 flex items-center justify-between">
              <h3 className="font-serif text-xl font-semibold text-neutral-900">
                {checkoutStep === 'cart' ? `Your Bag (${cartCount})` : 'Checkout'}
              </h3>
              <button
                onClick={() => setIsCartOpen(false)}
                aria-label="Close bag"
                className="p-2 rounded-full hover:bg-neutral-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {checkoutStep === 'cart' ? (
              <>
                <div className="flex-1 overflow-y-auto p-6 space-y-4">
                  {cart.length === 0 ? (
                    <div className="text-center py-16">
                      <ShoppingBag className="w-10 h-10 text-neutral-300 mx-auto mb-3" />
                      <p className="text-sm font-medium text-neutral-700 mb-1">
                        Your bag is empty
                      </p>
                      <p className="text-xs text-neutral-500 mb-5">
                        Discover authentic branded clothing &amp; sneakers.
                      </p>
                      <button
                        onClick={() => setIsCartOpen(false)}
                        className="px-5 py-2.5 rounded-full bg-neutral-900 text-white text-xs font-semibold"
                      >
                        Start Shopping
                      </button>
                    </div>
                  ) : (
                    cart.map((item) => (
                      <div
                        key={`${item.id}-${item.size}`}
                        className="flex gap-3.5 pb-4 border-b border-neutral-100"
                      >
                        <img
                          src={item.image}
                          alt={item.name}
                          className="w-20 h-24 object-cover rounded-xl bg-neutral-100"
                        />
                        <div className="flex-1 flex flex-col justify-between">
                          <div>
                            <h4 className="text-sm font-medium text-neutral-900">
                              {item.name}
                            </h4>
                            <p className="text-xs text-neutral-500">Size: {item.size}</p>
                          </div>
                          <div className="flex items-center justify-between">
                            <span className="text-sm font-semibold">
                              {formatZMW(item.price * item.qty)}
                            </span>
                            <div className="flex items-center gap-2 border border-neutral-200 rounded-full px-2 py-0.5">
                              <button
                                onClick={() => updateCartQty(item.id, item.size, -1)}
                                aria-label="Decrease quantity"
                                className="p-1.5"
                              >
                                <Minus className="w-3.5 h-3.5" />
                              </button>
                              <span className="text-xs font-semibold w-4 text-center">
                                {item.qty}
                              </span>
                              <button
                                onClick={() => updateCartQty(item.id, item.size, 1)}
                                aria-label="Increase quantity"
                                className="p-1.5"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                {cart.length > 0 && (
                  <div className="p-6 border-t border-neutral-200 bg-neutral-50">
                    <div className="flex justify-between text-base font-bold text-neutral-900 mb-4">
                      <span>Subtotal</span>
                      <span>{formatZMW(cartTotal)}</span>
                    </div>
                    <button
                      onClick={() => setCheckoutStep('details')}
                      className="w-full py-3.5 rounded-full bg-neutral-900 text-white text-sm font-semibold hover:bg-neutral-800 transition-colors"
                    >
                      Proceed to Checkout
                    </button>
                  </div>
                )}
              </>
            ) : (
              <form
                noValidate
                onSubmit={handlePlaceOrder}
                className="flex-1 overflow-y-auto p-6 space-y-4 flex flex-col"
              >
                <button
                  type="button"
                  onClick={() => setCheckoutStep('cart')}
                  className="text-xs font-medium text-neutral-500 flex items-center gap-1 hover:text-neutral-900 self-start"
                >
                  <ArrowLeft className="w-3.5 h-3.5" /> Back to bag
                </button>

                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1">
                    Full Name
                  </label>
                  <input
                    type="text"
                    value={checkoutForm.customerName}
                    onChange={(e) => {
                      setCheckoutForm({ ...checkoutForm, customerName: e.target.value });
                      if (checkoutErrors.customerName)
                        setCheckoutErrors({ ...checkoutErrors, customerName: null });
                    }}
                    placeholder="e.g. Mutale Banda"
                    className={`w-full px-3.5 py-2.5 rounded-xl border text-sm focus:outline-none focus:ring-2 ${
                      checkoutErrors.customerName
                        ? 'border-red-400 focus:ring-red-200'
                        : 'border-neutral-300 focus:ring-neutral-900/15'
                    }`}
                  />
                  {checkoutErrors.customerName && (
                    <p className="text-[11px] text-red-600 mt-1">
                      {checkoutErrors.customerName}
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1">
                    Zambian Phone Number (+260 / 09 / 07)
                  </label>
                  <input
                    type="tel"
                    value={checkoutForm.phone}
                    onChange={(e) => {
                      setCheckoutForm({ ...checkoutForm, phone: e.target.value });
                      if (checkoutErrors.phone)
                        setCheckoutErrors({ ...checkoutErrors, phone: null });
                    }}
                    placeholder="+260 97 000 0000"
                    className={`w-full px-3.5 py-2.5 rounded-xl border text-sm focus:outline-none focus:ring-2 ${
                      checkoutErrors.phone
                        ? 'border-red-400 focus:ring-red-200'
                        : 'border-neutral-300 focus:ring-neutral-900/15'
                    }`}
                  />
                  {checkoutErrors.phone && (
                    <p className="text-[11px] text-red-600 mt-1">
                      {checkoutErrors.phone}
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1">
                    City / Town
                  </label>
                  <select
                    value={checkoutForm.city}
                    onChange={(e) =>
                      setCheckoutForm({ ...checkoutForm, city: e.target.value })
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-300 text-sm bg-white"
                  >
                    {ZAMBIAN_CITIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1">
                    Delivery Directions &amp; Landmarks
                  </label>
                  <textarea
                    rows={3}
                    value={checkoutForm.directions}
                    onChange={(e) => {
                      setCheckoutForm({ ...checkoutForm, directions: e.target.value });
                      if (checkoutErrors.directions)
                        setCheckoutErrors({ ...checkoutErrors, directions: null });
                    }}
                    placeholder="e.g. Woodlands, near Manda Hill / blue gate opposite Total filling station..."
                    className={`w-full px-3.5 py-2.5 rounded-xl border text-sm focus:outline-none focus:ring-2 ${
                      checkoutErrors.directions
                        ? 'border-red-400 focus:ring-red-200'
                        : 'border-neutral-300 focus:ring-neutral-900/15'
                    }`}
                  />
                  {checkoutErrors.directions && (
                    <p className="text-[11px] text-red-600 mt-1">
                      {checkoutErrors.directions}
                    </p>
                  )}
                </div>

                {/* Mobile Money Selection */}
                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-2">
                    Select Payment Method
                  </label>
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() =>
                        setCheckoutForm({ ...checkoutForm, paymentMethod: 'MTN MoMo' })
                      }
                      className={`p-3 rounded-xl border-2 text-left transition-all ${
                        checkoutForm.paymentMethod === 'MTN MoMo'
                          ? 'border-[#FFCC00] bg-[#FFCC00]/15'
                          : 'border-neutral-200 hover:border-neutral-300'
                      }`}
                    >
                      <span className="inline-block px-2 py-0.5 rounded bg-[#FFCC00] text-neutral-900 text-[10px] font-bold mb-1">
                        MTN MoMo
                      </span>
                      <span className="block text-xs font-medium text-neutral-800">
                        *303# / App
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setCheckoutForm({
                          ...checkoutForm,
                          paymentMethod: 'Airtel Money'
                        })
                      }
                      className={`p-3 rounded-xl border-2 text-left transition-all ${
                        checkoutForm.paymentMethod === 'Airtel Money'
                          ? 'border-[#E60000] bg-[#E60000]/10'
                          : 'border-neutral-200 hover:border-neutral-300'
                      }`}
                    >
                      <span className="inline-block px-2 py-0.5 rounded bg-[#E60000] text-white text-[10px] font-bold mb-1">
                        Airtel Money
                      </span>
                      <span className="block text-xs font-medium text-neutral-800">
                        *778# / App
                      </span>
                    </button>
                  </div>
                </div>

                <div className="mt-auto pt-4">
                  <p className="flex justify-between text-sm text-neutral-700">
                    <span>Delivery to {checkoutForm.city}</span>
                    <strong>{deliveryFee === undefined ? 'Confirmed by chat' : deliveryFee === 0 ? 'Free' : formatZMW(deliveryFee)}</strong>
                  </p>
                  <button
                    type="submit"
                    disabled={isSubmittingOrder}
                    className="w-full py-3.5 rounded-full bg-neutral-900 text-white text-sm font-semibold hover:bg-neutral-800 transition-colors disabled:opacity-60 flex items-center justify-center gap-2"
                  >
                    {isSubmittingOrder ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Securing Order...
                      </>
                    ) : (
                      `Place Order — ${formatZMW(cartTotal + (deliveryFee || 0))}`
                    )}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* ================= PAYMENT TROUBLESHOOTING MODAL ================= */}
      {isHelpOpen && (
        <div
          onClick={() => setIsHelpOpen(false)}
          className="zl-fade fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="zl-pop max-h-[90dvh] overflow-y-auto bg-white rounded-3xl max-w-lg w-full p-6 sm:p-7 shadow-2xl relative"
          >
            <button
              onClick={() => setIsHelpOpen(false)}
              aria-label="Close payment help"
              className="absolute top-4 right-4 p-2 rounded-full hover:bg-neutral-100"
            >
              <X className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2.5 mb-4">
              <div className="w-10 h-10 rounded-full bg-amber-50 text-amber-600 flex items-center justify-center">
                <AlertCircle className="w-5 h-5" />
              </div>
              <h3 className="font-serif text-xl font-semibold text-neutral-900">
                Need Help with Payment?
              </h3>
            </div>
            <div className="space-y-3 text-sm text-neutral-600 mb-6">
              <div className="p-3 rounded-xl bg-neutral-50 border border-neutral-200">
                <strong className="text-neutral-900 block mb-0.5">
                  Delayed Confirmation SMS
                </strong>
                Sometimes MTN MoMo or Airtel Money networks take 2–5 minutes. Do not
                send money twice—check your balance first.
              </div>
              <div className="p-3 rounded-xl bg-neutral-50 border border-neutral-200">
                <strong className="text-neutral-900 block mb-0.5">
                  Network Timeout / Wrong PIN
                </strong>
                Ensure your phone has strong signal and dial MTN *303# or Airtel *778# directly instead of
                waiting for the pop-up prompt.
              </div>
              <div className="p-3 rounded-xl bg-neutral-50 border border-neutral-200">
                <strong className="text-neutral-900 block mb-0.5">
                  Manual Verification
                </strong>
                If your account was debited but you have no screenshot, message us
                by chat or email with your Reference ID.
              </div>
            </div>
            <button
              onClick={() => {
                setIsHelpOpen(false);
                setIsChatOpen(true);
                setChatInput('Hi, I need help with my mobile money payment.');
              }}
              className="w-full py-3 rounded-full bg-neutral-900 text-white text-sm font-semibold hover:bg-neutral-800 flex items-center justify-center gap-2"
            >
              <MessageCircle className="w-4 h-4" />
              Contact Support via Live Chat
            </button>
          </div>
        </div>
      )}

      {/* ================= FLOATING LIVE CHAT & NEGOTIATION WIDGET ================= */}
      <div className="zl-safe fixed bottom-4 right-4 z-40">
        {unread > 0 && !isChatOpen && (
          <span aria-label={`${unread} unread replies`} className="zl-bump absolute -top-1 -right-1 z-10 min-w-5 h-5 px-1 flex items-center justify-center rounded-full bg-red-600 text-white text-xs font-bold pointer-events-none">
            {unread}
          </span>
        )}
        {!isChatOpen ? (
          <button
            onClick={() => setIsChatOpen(true)}
            className="flex items-center gap-2 px-4 py-3.5 rounded-full bg-neutral-900 text-white shadow-xl hover:bg-neutral-800 transition-all hover:scale-105"
          >
            <MessageCircle className="w-5 h-5" />
            <span className="text-sm font-medium hidden sm:inline">
              Chat / Negotiate
            </span>
          </button>
        ) : (
          <div className="zl-pop w-[calc(100vw-2rem)] sm:w-96 h-[min(460px,75dvh)] bg-white rounded-3xl shadow-2xl border border-neutral-200 flex flex-col overflow-hidden">
            <div className="bg-neutral-900 text-white px-5 py-4 flex items-center justify-between">
              <div>
                <h4 className="font-semibold text-sm">ZedLuxe Concierge</h4>
                <p className="text-[11px] text-neutral-300 flex items-center gap-1.5">
                  
                  We reply here
                </p>
              </div>
              <button
                onClick={() => setIsChatOpen(false)}
                aria-label="Close chat"
                className="p-1.5 rounded-full hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#FAF9F6]">
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col ${
                    msg.sender === 'buyer' ? 'items-end' : 'items-start'
                  }`}
                >
                  <div
                    className={`max-w-[82%] px-3.5 py-2.5 rounded-2xl text-xs leading-relaxed ${
                      msg.sender === 'buyer'
                        ? 'bg-neutral-900 text-white rounded-br-sm'
                        : 'bg-white border border-neutral-200 text-neutral-800 rounded-bl-sm'
                    }`}
                  >
                    {msg.text}
                  </div>
                  <span className="text-[10px] text-neutral-400 mt-1 px-1">
                    {msg.time}
                  </span>
                </div>
              ))}
              <div ref={chatEndRef} />
            </div>

            <form
              onSubmit={handleSendMessage}
              className="p-3 bg-white border-t border-neutral-200 flex gap-2"
            >
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Type an offer or question..."
                className="flex-1 px-3.5 py-2 rounded-full bg-neutral-100 text-xs focus:outline-none focus:ring-2 focus:ring-neutral-900/15"
              />
              <button
                type="submit"
                aria-label="Send message"
                className="w-9 h-9 rounded-full bg-neutral-900 text-white flex items-center justify-center hover:bg-neutral-800 shrink-0"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        )}
      </div>

      {/* ================= FOOTER ================= */}
      <footer className="bg-white border-t border-neutral-200 mt-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-neutral-500">
          <div className="flex items-center gap-2">
            <span className="font-serif font-semibold text-neutral-900 text-sm">
              ZedLuxe Boutique
            </span>
            <span>• Lusaka, Zambia</span>
          </div>
          <div className="flex items-center gap-5">
            <button
              onClick={() => setIsHelpOpen(true)}
              className="hover:text-neutral-900 transition-colors"
            >
              Payment Help
            </button>
            
            <a href={`mailto:${CONFIG.email}`} className="underline">{CONFIG.email}</a>
            
          </div>
        </div>
      </footer>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ZedLuxeApp />
    </ErrorBoundary>
  );
}