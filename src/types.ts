export interface User {
  id: string;
  storeName: string;
  displayName: string;
}

export interface InventoryItem {
  id: string;
  name: string;
  min: number;
  unit: string;
  category: string;
  stock: number;
  store: string;
  alert_sent?: boolean;
}

export interface RecipeIngredient {
  id?: string;
  menu_name: string;
  ingredient_name: string;
  amount_per_sale: number;
  unit: string;
  store: string;
}

export interface IngredientRow {
  ingredient_name: string;
  amount: number;
  unit: string;
}

export interface SalesHistory {
  id?: string;
  menu_name: string;
  quantity: number;
  sales_amount: number;
  store: string;
  created_at?: string;
}

export interface PurchaseHistory {
  id?: string;
  item_name: string;
  qty: number;
  price?: number;
  supplier?: string;
  delivery_date: string;
  store: string;
}

export interface OcrResult {
  item_name: string;
  qty: number;
  unit?: string;
  price?: number;
  supplier?: string;
  delivery_date: string;
}

export interface SyncQueueItem {
  id: string;
  action: 'update_stock' | 'add_inventory' | 'update_inventory' | 'delete_inventory' | 'add_recipe' | 'delete_recipe' | 'add_sales' | 'add_purchase';
  payload: any;
  timestamp: number;
}
