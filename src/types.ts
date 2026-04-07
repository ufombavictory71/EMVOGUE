export interface Product {
  id: string;
  name: string;
  description?: string;
  price: number;
  image: string;
  video?: string;
  category: "T-shirts" | "Baggy jeans" | "Joggers" | "Shorts" | "Watches" | "Belts";
  featured?: boolean;
  stock: number;
  createdAt?: any;
}

export interface Order {
  id: string;
  userId: string;
  items: {
    productId: string;
    name: string;
    price: number;
    quantity: number;
    image: string;
  }[];
  total: number;
  currency: string;
  status: 'pending' | 'completed' | 'cancelled';
  createdAt: any;
}

export interface DiscountCode {
  id: string;
  code: string;
  type: 'percentage' | 'fixed';
  value: number;
  active: boolean;
  createdAt: any;
}

export interface Review {
  id: string;
  productId: string;
  userName: string;
  rating: number;
  comment: string;
  status: 'pending' | 'approved';
  createdAt: any;
}

export interface UserProfile {
  uid: string;
  email: string;
  role: 'admin' | 'user';
}

export interface WishlistItem {
  id: string;
  userId: string;
  productId: string;
  createdAt: any;
}
