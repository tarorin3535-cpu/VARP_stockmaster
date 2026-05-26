import React, { useState, useEffect } from 'react';
import { 
  LayoutDashboard, Box, ShoppingCart, BarChart3, 
  Store, Camera, LogOut, AlertTriangle, Sparkles, 
  Search, Plus, Trash2, Loader2, Minus, History, Utensils, FileUp, MoreHorizontal, X, FileText, Edit2, DollarSign,
  Smartphone, Mail, Send, Wifi, WifiOff, FileDown, Activity, RefreshCw
} from 'lucide-react';
import Tesseract from 'tesseract.js';
import { createClient } from '@supabase/supabase-js';
import Papa from 'papaparse';

// 型定義のインポート
import { 
  User, 
  InventoryItem, 
  RecipeIngredient, 
  IngredientRow, 
  SalesHistory, 
  PurchaseHistory, 
  OcrResult,
  SyncQueueItem
} from './types';

// ==========================================
// 🌏 設定 (Supabase)
// ==========================================
const SUPABASE_URL = "https://blagmmyqycssirvtrfwe.supabase.co";
const SUPABASE_KEY = "sb_publishable_eBcdki9vSbZY-ixeXaNXgg_NWCvMrmX";
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

// パスワード照合のためのヘルパー型（アカウント配列検索用）
interface StoreAccountWithPass extends User {
  pass: string;
}
const CREDENTIALS: StoreAccountWithPass[] = [
  { id: "ponzo01", pass: "kichijoji77", storeName: "ponzo 吉祥寺", displayName: "スタッフ" },
  { id: "admin", pass: "admin88", storeName: "ponzo 吉祥寺", displayName: "統括管理者" }
];

const CATEGORIES = ["肉類", "野菜", "魚介", "乳製品", "調味料", "飲料", "消耗品", "その他"];
const UNITS = ["g", "kg", "ml", "L", "個", "本", "枚", "杯", "缶", "袋", "パック", "箱"];

// ==========================================
// 💾 ローカルストレージフォールバック
// ==========================================
const INITIAL_INVENTORY: InventoryItem[] = [
  { id: "local-inv-1", name: "たまねぎ", min: 10, unit: "kg", category: "野菜", stock: 2.5, store: "ponzo 吉祥寺", alert_sent: false },
  { id: "local-inv-2", name: "牛乳", min: 24, unit: "本", category: "乳製品", stock: 4.0, store: "ponzo 吉祥寺", alert_sent: false },
  { id: "local-inv-3", name: "鶏もも肉", min: 5, unit: "kg", category: "肉類", stock: 1.2, store: "ponzo 吉祥寺", alert_sent: false }
];

const getLocalStorage = <T,>(key: string, defaultVal: T): T => {
  try {
    const data = localStorage.getItem(`stockmaster_${key}`);
    return data ? JSON.parse(data) : defaultVal;
  } catch {
    return defaultVal;
  }
};

const setLocalStorage = <T,>(key: string, data: T) => {
  try {
    localStorage.setItem(`stockmaster_${key}`, JSON.stringify(data));
  } catch (e) {
    console.error("localStorage保存失敗:", e);
  }
};

// ==========================================
// 🧠 自動化ロジック (監視エンジン)
// ==========================================
const checkAndSendLine = async (storeName: string, updatedItems: InventoryItem[]) => {
  // まだ通知を送っておらず、かつ在庫がminを下回った商品を抽出
  const needsAlert = updatedItems.filter(i => i.stock < i.min && !i.alert_sent);
  
  if (needsAlert.length > 0) {
    try {
      const resp = await fetch("/api/send-line", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ storeName, lowStockItems: needsAlert })
      });
      
      if (resp.ok) {
        // 通知を送った商品のフラグをtrueにする
        for (const item of needsAlert) {
          try {
            await supabase.from('inventory').update({ alert_sent: true }).eq('id', item.id);
          } catch {}
        }
      } else {
        const errInfo = await resp.json().catch(() => ({}));
        console.warn("LINE自動通知APIエラー:", errInfo.message || errInfo.error || "Unknown error");
      }
    } catch (e) { 
      console.error("LINE自動通知失敗:", e); 
    }
  }
};

const convertToInventoryUnit = (amount: number, recipeUnit: string, inventoryUnit: string): number => {
  const val = parseFloat(amount.toString()) || 0;
  if (recipeUnit === inventoryUnit) return val;
  if (recipeUnit === 'g' && inventoryUnit === 'kg') return val / 1000;
  if (recipeUnit === 'ml' && inventoryUnit === 'L') return val / 1000;
  return val;
};

// ==========================================
// 🛠 カスタム通知＆ダイアログコンポーネント
// ==========================================

interface ToastItem {
  id: string;
  type: 'success' | 'error' | 'info';
  message: string;
}

interface ToastListProps {
  toasts: ToastItem[];
  onClose: (id: string) => void;
}

function ToastList({ toasts, onClose }: ToastListProps) {
  return (
    <div className="fixed bottom-5 right-5 z-[250] space-y-3 max-w-sm w-full pointer-events-none px-4 sm:px-0">
      {toasts.map(t => (
        <div 
          key={t.id} 
          className={`p-4 rounded-2xl shadow-xl border text-sm font-semibold flex items-center gap-3 pointer-events-auto animate-in slide-in-from-bottom-5 duration-300 ${
            t.type === 'success' ? 'bg-emerald-50 border-emerald-100 text-emerald-800' :
            t.type === 'error' ? 'bg-red-50 border-red-100 text-red-800' :
            'bg-blue-50 border-blue-100 text-blue-800'
          }`}
        >
          {t.type === 'success' && <div className="text-emerald-500 font-bold text-base flex-shrink-0">✔</div>}
          {t.type === 'error' && <div className="text-red-500 font-bold text-base flex-shrink-0">⚠️</div>}
          {t.type === 'info' && <div className="text-blue-500 font-bold text-base flex-shrink-0">ℹ</div>}
          <div className="flex-1 text-left line-clamp-3">{t.message}</div>
          <button onClick={() => onClose(t.id)} className="text-gray-400 hover:text-gray-600 font-bold ml-1 text-xs w-4 h-4 flex items-center justify-center rounded-full hover:bg-gray-100 flex-shrink-0">✕</button>
        </div>
      ))}
    </div>
  );
}

interface CustomConfirmDialogProps {
  isOpen: boolean;
  title: string;
  message: string;
  onConfirm: () => void;
  onCancel: () => void;
}

function CustomConfirmDialog({ isOpen, title, message, onConfirm, onCancel }: CustomConfirmDialogProps) {
  if (!isOpen) return null;
  return (
    <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-[200] flex items-center justify-center p-4 animate-in fade-in">
      <div className="bg-white rounded-3xl p-6 max-w-sm w-full border border-gray-100 shadow-2xl animate-in zoom-in-95 space-y-6 text-left">
        <div className="space-y-2">
          <h3 className="font-bold text-lg text-[#1A1A1A]">{title}</h3>
          <p className="text-gray-500 text-sm whitespace-pre-wrap">{message}</p>
        </div>
        <div className="flex gap-3">
          <button 
            onClick={onCancel} 
            className="flex-1 bg-gray-50 hover:bg-gray-100 text-gray-700 py-3 px-4 rounded-xl text-sm font-semibold transition-colors border border-gray-100"
          >
            キャンセル
          </button>
          <button 
            onClick={onConfirm} 
            className="flex-1 bg-red-600 hover:bg-red-700 text-white py-3 px-4 rounded-xl text-sm font-semibold transition-colors shadow-sm shadow-red-500/10"
          >
            削除する
          </button>
        </div>
      </div>
    </div>
  );
}

// ==========================================
// 🏡 メインアプリ
// ==========================================
export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [tab, setTab] = useState<string>(() => {
    try {
      const searchParams = new URLSearchParams(window.location.search);
      const urlTab = searchParams.get('tab');
      if (urlTab && ['dash', 'inv', 'recipe', 'order', 'sales', 'ocr', 'history'].includes(urlTab)) {
        return urlTab;
      }
    } catch (e) {
      console.warn("TAB URLパラメータの取得に失敗しました:", e);
    }
    return 'dash';
  });
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [dbLoading, setDbLoading] = useState<boolean>(true);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState<boolean>(false);
  const [isMobileQRModalOpen, setIsMobileQRModalOpen] = useState<boolean>(false);

  // 💾 オンオフ完全同期エンジン(Sync Queue Engine)の状態定義
  const [syncQueue, setSyncQueue] = useState<SyncQueueItem[]>([]);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [isOnline, setIsOnline] = useState<boolean>(navigator.onLine);

  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const showToast = (message: string, type: 'success' | 'error' | 'info' = 'success') => {
    const id = Math.random().toString(36).substring(2, 9);
    setToasts(prev => [...prev, { id, type, message }]);
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, 4000);
  };

  // オンライン・オフライン検知と復帰自動同期のバインディング
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      showToast("インターネット接続を検出。未同期のデータを自動同期しています...", "info");
      triggerSync();
    };
    const handleOffline = () => {
      setIsOnline(false);
      showToast("ネットワーク接続が切断されました。オフラインモードでローカルに極小データ保存中...", "error");
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [user]);

  // 同期キューのロードと自動同期の間欠タイマー
  useEffect(() => {
    if (user) {
      const savedQueue = getLocalStorage<SyncQueueItem[]>(`sync_queue_${user.storeName}`, []);
      setSyncQueue(savedQueue);
      if (savedQueue.length > 0 && navigator.onLine) {
        triggerSync(savedQueue);
      }
    }
  }, [user]);

  // 15秒ごとの自動回収・競合自動解決リトライ
  useEffect(() => {
    if (!user || syncQueue.length === 0 || !navigator.onLine) return;
    const timer = setInterval(() => {
      triggerSync();
    }, 15000);
    return () => clearInterval(timer);
  }, [user, syncQueue]);

  // キュー追加ハンドラー
  const addToSyncQueue = (action: SyncQueueItem['action'], payload: any) => {
    if (!user) return;
    const newItem: SyncQueueItem = {
      id: 'sq-' + Math.random().toString(36).substring(2, 9) + '-' + Date.now(),
      action,
      payload,
      timestamp: Date.now()
    };
    const updated = [...syncQueue, newItem];
    setSyncQueue(updated);
    setLocalStorage(`sync_queue_${user.storeName}`, updated);
    
    // 投げ込みと同時にバックグラウンド非同期試行
    triggerSync(updated);
  };

  // キュー全件処理エンジン
  const triggerSync = async (targetQueue?: SyncQueueItem[]) => {
    const queueToProcess = targetQueue || syncQueue;
    if (queueToProcess.length === 0 || isSyncing || !navigator.onLine || !user) return;

    setIsSyncing(true);
    let currentQ = [...queueToProcess];
    const storeName = user.storeName;

    while (currentQ.length > 0 && navigator.onLine) {
      const item = currentQ[0];
      try {
        let success = false;
        
        switch (item.action) {
          case 'update_stock': {
            const { error } = await supabase.from('inventory').update({ 
              stock: item.payload.stock, 
              alert_sent: item.payload.alert_sent 
            }).eq('id', item.payload.id);
            if (!error) success = true;
            break;
          }
          case 'add_inventory': {
            const { error } = await supabase.from('inventory').insert([{
              name: item.payload.name,
              min: item.payload.min,
              unit: item.payload.unit,
              category: item.payload.category,
              stock: item.payload.stock,
              store: storeName,
              alert_sent: false
            }]);
            if (!error) success = true;
            break;
          }
          case 'update_inventory': {
            const { error } = await supabase.from('inventory').update({
              name: item.payload.name,
              min: item.payload.min,
              unit: item.payload.unit,
              category: item.payload.category,
              stock: item.payload.stock
            }).eq('id', item.payload.id);
            if (!error) success = true;
            break;
          }
          case 'delete_inventory': {
            const { error } = await supabase.from('inventory').delete().eq('id', item.payload.id);
            if (!error) success = true;
            break;
          }
          case 'delete_recipe': {
            const { error } = await supabase.from('recipes').delete()
              .eq('menu_name', item.payload.menu_name)
              .eq('store', storeName);
            if (!error) success = true;
            break;
          }
          case 'add_recipe': {
            const { error } = await supabase.from('recipes').insert(item.payload.records);
            if (!error) success = true;
            break;
          }
          case 'add_sales': {
            const cleanPayload = { ...item.payload };
            if (cleanPayload.id && String(cleanPayload.id).startsWith('s-')) {
              delete cleanPayload.id; // DB側自動採番に委ねる
            }
            const { error } = await supabase.from('sales_history').insert([cleanPayload]);
            if (!error) success = true;
            break;
          }
          case 'add_purchase': {
            const cleanPayload = { ...item.payload };
            if (cleanPayload.id && String(cleanPayload.id).startsWith('h-')) {
              delete cleanPayload.id;
            }
            const { error } = await supabase.from('purchase_history').insert([cleanPayload]);
            if (!error) success = true;
            break;
          }
        }

        if (success) {
          currentQ.shift();
          setSyncQueue(currentQ);
          setLocalStorage(`sync_queue_${storeName}`, currentQ);
        } else {
          // 応答エラーや制約エラーの場合は、リビジョン競合の可能性もあるため一端諦め
          break;
        }
      } catch (err) {
        console.warn("Supabase Asynchronous Background Sync wait:", err);
        break; // オフライン等の例外時はループ脱出
      }
    }
    setIsSyncing(false);
  };

  // 📥 汎用 CSV エクスポートメソッド (Excel 文字化け回避 BOM 装備、他POS・会計ソフト連携用)
  const exportToCSV = (data: any[], filename: string, headers: string[], keys: string[]) => {
    if (!data || data.length === 0) {
      showToast("エクスポート対象のデータが空です", "info");
      return;
    }
    
    const csvContent = [
      headers.join(","),
      ...data.map(row => 
        keys.map(k => {
          const val = row[k] !== undefined && row[k] !== null ? row[k] : '';
          const strVal = typeof val === 'object' ? JSON.stringify(val) : String(val);
          return `"${strVal.replace(/"/g, '""')}"`;
        }).join(",")
      )
    ].join("\r\n");

    const bom = new Uint8Array([0xEF, 0xBB, 0xBF]);
    const blob = new Blob([bom, csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `${filename}_${user?.storeName}_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showToast("CSVデータを書き出しました。Excel等で開封可能です！", "success");
  };

  useEffect(() => {
    if (!user) return;
    fetchItems();
    
    let channel: any = null;
    try {
      channel = supabase.channel('realtime-sync').on('postgres_changes', { event: '*', schema: 'public', table: 'inventory' }, () => fetchItems()).subscribe();
    } catch (err) {
      console.warn("リアルタイム同期チャンネルの作成失敗:", err);
    }
    
    return () => {
      if (channel) {
        try {
          supabase.removeChannel(channel);
        } catch {}
      }
    };
  }, [user]);

  const fetchItems = async () => {
    if (!user) return;
    try {
      const { data, error } = await supabase.from('inventory').select('*').eq('store', user.storeName).order('name', { ascending: true });
      if (error) throw error;
      if (data) {
        const fetchedItems = data as InventoryItem[];
        setItems(fetchedItems);
        setLocalStorage(`inventory_${user.storeName}`, fetchedItems);
        checkAndSendLine(user.storeName, fetchedItems);
      } else {
        throw new Error("データなし");
      }
    } catch (e) {
      console.warn("Supabaseからの在庫取得に失敗。ローカルデータを使用します:", e);
      const local = getLocalStorage<InventoryItem[]>(`inventory_${user.storeName}`, []);
      if (local.length === 0) {
        const initial = INITIAL_INVENTORY.map(item => ({ ...item, store: user.storeName }));
        setItems(initial);
        setLocalStorage(`inventory_${user.storeName}`, initial);
      } else {
        setItems(local);
      }
    } finally { setDbLoading(false); }
  };

  if (!user) return <LoginPage onLogin={(u) => setUser(u)} showToast={showToast} />;

  const currentItems = items || [];
  const lowStockItems = currentItems.filter(i => i.stock < i.min);

  // 在庫調整ロジック（更新時に自動トリガー＆キューイング）
  const updateStock = async (id: string, n: number) => {
    const item = items.find(i => i.id === id);
    if (!item) return;
    const newStock = Math.max(0, parseFloat((item.stock + n).toFixed(2)));
    const alertSent = newStock > item.min ? false : item.alert_sent;
    
    // UIを即座にローカル描画して最強レスポンス
    const updated = items.map(i => i.id === id ? { ...i, stock: newStock, alert_sent: alertSent } : i);
    setItems(updated);
    setLocalStorage(`inventory_${user.storeName}`, updated);

    // 同期キュー経由で安全に非同期セーブ
    addToSyncQueue('update_stock', { id, stock: newStock, alert_sent: alertSent });
  };

  return (
    <div className="flex min-h-screen bg-[#F9FAFB] text-[#1A1A1A] font-sans overflow-hidden">
      <aside className="hidden lg:flex w-64 bg-white border-r border-gray-100 flex-col p-6 fixed h-full z-50">
        <div className="flex items-center gap-3 mb-10">
          <div className="bg-blue-600 rounded-xl p-1.5 text-white flex items-center justify-center">
            <Utensils size={18} />
          </div>
          <span className="font-bold text-lg tracking-tight text-[#1A1A1A]">STOCKMASTER</span>
        </div>
        
        <div className="mb-4 p-4 bg-gray-50 rounded-2xl border border-gray-100 text-center">
          <div className="text-sm font-semibold text-gray-700 flex items-center justify-center gap-2"><Store size={14}/> {user.storeName}</div>
        </div>

        {/* 💾 オンオフ完全同期エンジン(Sync Queue Engine)可視化メーター */}
        <div className="mb-6 p-4 rounded-2xl border text-xs space-y-2 text-left bg-white shadow-sm border-gray-100">
          <div className="flex items-center justify-between font-bold text-gray-600">
            <span className="flex items-center gap-2">
              {isOnline ? (
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                </span>
              ) : (
                <span className="relative flex h-2 w-2">
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-red-500"></span>
                </span>
              )}
              {isOnline ? (
                <span className="text-emerald-700 font-semibold">オンライン</span>
              ) : (
                <span className="text-red-700 font-semibold">オフライン稼働中</span>
              )}
            </span>
            <span className="font-mono text-[9px] text-gray-400 flex items-center gap-1">
              {isOnline ? <Wifi size={10} className="text-emerald-500" /> : <WifiOff size={10} className="text-red-500" />}
              SYNC
            </span>
          </div>
          
          <div className="flex items-center justify-between text-gray-500 text-[10px]">
            <span>保留中の送信データ:</span>
            <span className={`font-mono font-bold ${syncQueue.length > 0 ? 'text-blue-600 animate-pulse text-xs bg-blue-50 px-1.5 py-0.5 rounded' : 'text-gray-400'}`}>
              {syncQueue.length} 件
            </span>
          </div>

          {isSyncing && (
            <div className="flex items-center gap-2 text-blue-600 font-bold text-[9px] uppercase tracking-wide animate-pulse">
              <RefreshCw size={8} className="animate-spin" />
              クラウドと通信・同期中...
            </div>
          )}
        </div>

        <nav className="flex-1 space-y-1">
          <NavBtn active={tab==='dash'} onClick={()=>setTab('dash')} icon={<LayoutDashboard/>} label="ダッシュボード" />
          <NavBtn active={tab==='inv'} onClick={()=>setTab('inv')} icon={<Box/>} label="在庫管理" />
          <NavBtn active={tab==='recipe'} onClick={()=>setTab('recipe')} icon={<Utensils/>} label="レシピ設定" />
          <NavBtn active={tab==='order'} onClick={()=>setTab('order')} icon={<ShoppingCart/>} label="発注リスト" badge={lowStockItems.length} />
          <NavBtn active={tab==='sales'} onClick={()=>setTab('sales')} icon={<FileUp/>} label="売上登録" />
          <NavBtn active={tab==='ocr'} onClick={()=>setTab('ocr')} icon={<Camera/>} label="伝票スキャン" />
          <NavBtn active={tab==='history'} onClick={()=>setTab('history')} icon={<History/>} label="入庫履歴" />
        </nav>
        <div className="mt-auto border-t border-gray-100 pt-4 space-y-2">
          <button onClick={() => setIsMobileQRModalOpen(true)} className="w-full flex items-center gap-2.5 text-sm font-semibold text-gray-500 hover:text-blue-600 transition-colors px-3 py-2.5 rounded-xl hover:bg-gray-50 text-left">
            <Smartphone size={16} />
            <span>スマホ連携 (QR)</span>
          </button>
          <button onClick={() => { setUser(null); setItems([]); }} className="w-full flex items-center gap-2.5 text-sm font-semibold text-gray-400 hover:text-red-500 transition-colors px-3 py-2.5 text-left">
            <LogOut size={16}/>
            <span>ログアウト</span>
          </button>
        </div>
      </aside>

      {/* Main Workspace Layout */}
      <div className="flex-1 lg:ml-64 flex h-screen overflow-hidden">
        <main className="flex-1 p-4 md:p-8 overflow-y-auto pb-24 lg:pb-8 bg-[#F9FAFB] transition-all duration-350">
          <div className="max-w-4xl mx-auto space-y-8 animate-in fade-in">
            {dbLoading ? <div className="h-64 flex flex-col items-center justify-center"><Loader2 className="animate-spin text-blue-600" size={32} /></div> : 
            <>
              {tab === 'dash' && <DashboardView user={user} lowStockCount={lowStockItems.length} setTab={setTab} />}
              {tab === 'inv' && <InventoryView items={currentItems} user={user} onComplete={fetchItems} updateStock={updateStock} showToast={showToast} exportToCSV={exportToCSV} />}
              {tab === 'recipe' && <RecipeView user={user} items={currentItems} onComplete={fetchItems} showToast={showToast} exportToCSV={exportToCSV} />}
              {tab === 'sales' && <SalesImportView user={user} items={currentItems} onComplete={fetchItems} showToast={showToast} />}
              {tab === 'ocr' && <OCRScannerView user={user} items={currentItems} onComplete={fetchItems} showToast={showToast} addToSyncQueue={addToSyncQueue} />}
              {tab === 'order' && <OrderView lowStock={lowStockItems} user={user} showToast={showToast} exportToCSV={exportToCSV} />}
              {tab === 'history' && <HistoryView user={user} exportToCSV={exportToCSV} />}
            </>}
          </div>
        </main>
      </div>

      <nav className="lg:hidden fixed bottom-0 left-0 right-0 bg-white/90 backdrop-blur-md border-t border-gray-100 flex justify-around items-center h-16 z-50 shadow-sm">
        <MobileTab active={tab==='dash'} onClick={()=>setTab('dash')} icon={<LayoutDashboard/>} label="ホーム" />
        <MobileTab active={tab==='inv'} onClick={()=>setTab('inv')} icon={<Box/>} label="在庫" />
        <MobileTab active={tab==='order'} onClick={()=>setTab('order')} icon={<ShoppingCart/>} label="発注" badge={lowStockItems.length} />
        <MobileTab active={isMobileMenuOpen} onClick={()=>setIsMobileMenuOpen(true)} icon={<MoreHorizontal/>} label="メニュー" />
      </nav>

      {isMobileMenuOpen && (
        <div className="lg:hidden fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-[100] flex flex-col justify-end animate-in fade-in">
          <div className="bg-white rounded-t-[2.5rem] p-8 space-y-6 animate-in slide-in-from-bottom shadow-xl">
            <div className="flex justify-between items-center mb-2 font-bold text-[#1A1A1A] border-b border-gray-100 pb-4">
              <span className="text-lg font-bold">操作メニュー</span>
              <button onClick={()=>setIsMobileMenuOpen(false)} className="p-2 bg-gray-50 rounded-full text-gray-400 hover:text-gray-600 transition-colors"><X size={20}/></button>
            </div>
            <div className="grid grid-cols-3 gap-4 pb-10">
              <MenuOption onClick={()=>{setTab('sales'); setIsMobileMenuOpen(false)}} icon={<FileUp className="text-blue-500"/>} label="売上登録" />
              <MenuOption onClick={()=>{setTab('ocr'); setIsMobileMenuOpen(false)}} icon={<Camera className="text-indigo-500"/>} label="伝票読取" />
              <MenuOption onClick={()=>{setTab('recipe'); setIsMobileMenuOpen(false)}} icon={<Utensils className="text-orange-500"/>} label="レシピ設定" />
              <MenuOption onClick={()=>{setTab('history'); setIsMobileMenuOpen(false)}} icon={<History className="text-emerald-500"/>} label="入庫履歴" />
              <MenuOption onClick={()=>{setIsMobileQRModalOpen(true); setIsMobileMenuOpen(false);}} icon={<Smartphone className="text-pink-500"/>} label="スマホ連携" />
              <MenuOption onClick={()=>{setUser(null); setIsMobileMenuOpen(false);}} icon={<LogOut className="text-gray-400"/>} label="ログアウト" />
            </div>
          </div>
        </div>
      )}

      {isMobileQRModalOpen && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-[200] flex items-center justify-center p-4 animate-in fade-in">
          <div className="bg-white rounded-[2.5rem] p-6 max-w-md w-full border border-gray-100 shadow-2xl animate-in zoom-in-95 space-y-6 text-center text-[#1A1A1A]">
            <div className="flex justify-between items-center pb-2 border-b border-gray-100">
              <h3 className="font-bold text-lg text-left inline-flex items-center gap-2"><Smartphone className="text-blue-600" size={20} /> モバイル連携 (QRコード)</h3>
              <button onClick={() => setIsMobileQRModalOpen(false)} className="p-2 bg-gray-50 hover:bg-gray-100 rounded-full text-gray-400 hover:text-gray-650 transition-colors"><X size={18} /></button>
            </div>
            
            <p className="text-gray-500 text-xs font-semibold leading-relaxed text-left">
              スマートフォンのカメラで以下のQRコードを読み取ると、即座に現場のスマートフォンから在庫の確認・編集・スキャンを連携していつでも実行できます。
            </p>

            <div className="bg-slate-50 p-6 rounded-3xl inline-block shadow-inner border border-gray-50 w-full">
              <img 
                src={`https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(window.location.href)}`} 
                alt="Mobile Connection QR" 
                className="w-44 h-44 mx-auto bg-white p-2 rounded-2xl shadow-sm border border-gray-200/50"
              />
              <p className="text-[10px] text-gray-400 font-extrabold mt-3 uppercase tracking-wider block select-all font-mono break-all leading-normal max-w-xs mx-auto">
                {window.location.href}
              </p>
            </div>

            <div className="space-y-3 text-left border-t border-gray-100 pt-5">
              <h4 className="text-xs font-black text-gray-700 uppercase tracking-wider">💡 ホーム画面への登録がおすすめです</h4>
              <div className="space-y-2 text-xs text-gray-500">
                <div className="flex gap-2">
                  <span className="bg-blue-100 text-blue-755 w-5 h-5 rounded-full flex items-center justify-center font-bold text-[10.5px] shrink-0">iOS</span>
                  <p><strong>Safari</strong>で開き、下部の <span className="bg-gray-100 py-0.5 px-2 rounded-md font-bold text-[11px]">共有</span> ボタン ➔ <strong>「ホーム画面に追加」</strong>を選択すると、本物のアプリのように全画面で軽快に動作します。</p>
                </div>
                <div className="flex gap-2">
                  <span className="bg-emerald-100 text-emerald-755 w-5 h-5 rounded-full flex items-center justify-center font-bold text-[10.5px] shrink-0">And</span>
                  <p><strong>Chrome</strong>で開き、右上の <span className="bg-gray-100 py-0.5 px-2 rounded-md font-bold text-[11px]">メニュー</span> ボタン ➔ <strong>「ホーム画面に追加」</strong>または「アプリをインストール」を選択してください。</p>
                </div>
              </div>
            </div>

            <button 
              onClick={() => {
                navigator.clipboard.writeText(window.location.href);
                showToast("URLをクリップボードにコピーしました！スマートフォンのチャット等に貼り付けて開けます。", "success");
              }} 
              className="w-full bg-blue-600 hover:bg-blue-700 text-white py-4.5 rounded-2xl font-bold text-sm shadow-md transition-all active:scale-95 cursor-pointer"
            >
              接続用URLをコピーする
            </button>
          </div>
        </div>
      )}

      <ToastList toasts={toasts} onClose={(id) => setToasts(prev => prev.filter(t => t.id !== id))} />
    </div>
  );
}

// ==========================================
// 🛠 部品コンポーネント (DashboardView)
// ==========================================

interface DashboardViewProps {
  user: User;
  lowStockCount: number;
  setTab?: (tab: string) => void;
}

function DashboardView({ user, lowStockCount, setTab }: DashboardViewProps) {
  return (
    <div className="space-y-8 text-[#1A1A1A] animate-in fade-in duration-500 text-left px-1 pb-16">
      
      {/* ウェルカムバナー */}
      <div className="bg-gradient-to-br from-blue-500 to-indigo-600 rounded-[2.5rem] p-8 text-white relative overflow-hidden shadow-md">
        <div className="absolute right-0 bottom-0 opacity-10 transform translate-x-12 translate-y-12 select-none pointer-events-none">
          <LayoutDashboard size={250} />
        </div>
        <div className="relative z-10 space-y-2">
          <span className="text-xs font-black tracking-widest uppercase bg-white/20 px-3 py-1 rounded-full w-max block">
            STOCKMASTER CONTROL
          </span>
          <h1 className="text-3xl font-black tracking-tight mt-1">
            こんにちは、{user.storeName}
          </h1>
          <p className="text-sm text-blue-100 font-medium max-w-lg leading-relaxed">
            STOCKMASTERはスマートな在庫予測・発注管理プラットフォームです。今日の在庫状況と売上予測を確認し、必要な発注手配を行いましょう。
          </p>
        </div>
      </div>

      {/* 状況サマリーカード */}
      <div className="grid md:grid-cols-3 gap-6">
        <div 
          onClick={() => setTab?.('order')}
          className={`bg-white border rounded-[2rem] p-6 shadow-sm flex items-center gap-5 transition-all cursor-pointer hover:shadow-md ${lowStockCount > 0 ? 'border-red-105 bg-red-50/10' : 'border-gray-150/70'}`}
        >
          <div className={`p-4 rounded-2.5xl shrink-0 ${lowStockCount > 0 ? 'bg-red-55 text-red-500 animate-pulse' : 'bg-emerald-50 text-emerald-500'}`}>
            <AlertTriangle size={24} />
          </div>
          <div>
            <p className="text-xs text-gray-400 font-bold uppercase">不足中の食材</p>
            <p className={`text-2xl font-black font-mono tracking-tight mt-0.5 ${lowStockCount > 0 ? 'text-red-500' : 'text-emerald-600'}`}>
              {lowStockCount} <span className="text-xs font-bold font-sans">品目</span>
            </p>
          </div>
        </div>

        <div 
          onClick={() => setTab?.('inv')}
          className="bg-white border border-gray-150/70 rounded-[2rem] p-6 shadow-sm flex items-center gap-5 transition-all cursor-pointer hover:shadow-md"
        >
          <div className="p-4 bg-blue-50 text-blue-500 rounded-2.5xl shrink-0">
            <Box size={24} />
          </div>
          <div>
            <p className="text-xs text-gray-400 font-bold uppercase">食材一覧</p>
            <p className="text-lg font-black text-gray-800 tracking-tight mt-1">
              在庫を確認・管理する
            </p>
          </div>
        </div>

        <div className="bg-white border border-gray-150/70 rounded-[2rem] p-6 shadow-sm flex items-center gap-5">
          <div className="p-4 bg-indigo-50 text-indigo-500 rounded-2.5xl shrink-0">
            <Sparkles size={24} />
          </div>
          <div>
            <p className="text-xs text-gray-400 font-bold uppercase">連携状況</p>
            <p className="text-lg font-black text-slate-800 mt-1">
              LINE公式連携：有効
            </p>
          </div>
        </div>
      </div>

      {/* クイックリンクパネル */}
      <div className="space-y-4">
        <h3 className="text-sm font-black text-gray-400 uppercase tracking-wider">⚡ クイックアクション</h3>
        
        <div className="grid sm:grid-cols-2 md:grid-cols-4 gap-4">
          <div onClick={() => setTab?.('inv')} className="bg-white hover:bg-slate-50 border border-gray-150 rounded-2.5xl p-5 shadow-sm hover:shadow transition-all cursor-pointer flex flex-col justify-between space-y-4 group">
            <div className="p-3 bg-blue-50 text-blue-600 rounded-xl w-max group-hover:bg-blue-600 group-hover:text-white transition-all">
              <Box size={18} />
            </div>
            <div>
              <h4 className="font-bold text-xs text-[#1A1A1A]">📦 在庫管理</h4>
              <p className="text-[10px] text-gray-400 mt-0.5">現在の在庫を一覧・調整・分類します</p>
            </div>
          </div>

          <div onClick={() => setTab?.('order')} className="bg-white hover:bg-slate-50 border border-gray-150 rounded-2.5xl p-5 shadow-sm hover:shadow transition-all cursor-pointer flex flex-col justify-between space-y-4 group">
            <div className="p-3 bg-emerald-50 text-emerald-600 rounded-xl w-max group-hover:bg-emerald-600 group-hover:text-white transition-all">
              <ShoppingCart size={18} />
            </div>
            <div>
              <h4 className="font-bold text-xs text-[#1A1A1A]">🛒 自動発注・通知</h4>
              <p className="text-[10px] text-gray-400 mt-0.5">食材不足へのLINE通知とメール送付</p>
            </div>
          </div>

          <div onClick={() => setTab?.('sales')} className="bg-white hover:bg-slate-50 border border-gray-150 rounded-2.5xl p-5 shadow-sm hover:shadow transition-all cursor-pointer flex flex-col justify-between space-y-4 group">
            <div className="p-3 bg-indigo-50 text-indigo-600 rounded-xl w-max group-hover:bg-indigo-600 group-hover:text-white transition-all">
              <FileUp size={18} />
            </div>
            <div>
              <h4 className="font-bold text-xs text-[#1A1A1A]">📊 売上登録・連携</h4>
              <p className="text-[10px] text-gray-400 mt-0.5">売上履歴から自動で消費量を予測</p>
            </div>
          </div>

          <div onClick={() => setTab?.('ocr')} className="bg-white hover:bg-slate-50 border border-gray-150 rounded-2.5xl p-5 shadow-sm hover:shadow transition-all cursor-pointer flex flex-col justify-between space-y-4 group">
            <div className="p-3 bg-pink-50 text-pink-600 rounded-xl w-max group-hover:bg-pink-600 group-hover:text-white transition-all">
              <Camera size={18} />
            </div>
            <div>
              <h4 className="font-bold text-xs text-[#1A1A1A]">📸 伝票OCR読取</h4>
              <p className="text-[10px] text-gray-400 mt-0.5">領収書や納品書をスキャンして自動入庫</p>
            </div>
          </div>
        </div>
      </div>

    </div>
  );
}

// ==========================================
// 🛠 部品コンポーネント (InventoryView)
// ==========================================

interface InventoryViewProps {
  items: InventoryItem[];
  user: User;
  onComplete: () => void;
  updateStock: (id: string, n: number) => Promise<void>;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
  exportToCSV: (data: any[], filename: string, headers: string[], keys: string[]) => void;
}

function InventoryView({ items, user, onComplete, updateStock, showToast, exportToCSV }: InventoryViewProps) {
  const [search, setSearch] = useState('');
  const [isAdding, setIsAdding] = useState(false);
  const [editingItem, setEditingItem] = useState<InventoryItem | null>(null);
  const [form, setForm] = useState({ name: '', min: 5, unit: 'kg', category: '肉類', stock: 0 });
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const saveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    
    const newItems = [...items];
    if (editingItem) {
      const idx = newItems.findIndex(i => i.id === editingItem.id);
      if (idx !== -1) {
        newItems[idx] = { ...newItems[idx], ...form };
      }
      setLocalStorage(`inventory_${user.storeName}`, newItems);
      
      try {
        await supabase.from('inventory').update({
          name: form.name,
          min: form.min,
          unit: form.unit,
          category: form.category,
          stock: form.stock
        }).eq('id', editingItem.id);
      } catch (err) {
        console.warn("Supabase保存失敗 (ローカルに保存完了):", err);
      }
      showToast("食材情報を更新しました");
    } else {
      const newItem: InventoryItem = {
        id: 'local-temp-' + Date.now(),
        ...form,
        store: user.storeName,
        alert_sent: false
      };
      const updated = [newItem, ...items];
      setLocalStorage(`inventory_${user.storeName}`, updated);
      
      try {
        await supabase.from('inventory').insert([{ ...form, store: user.storeName }]);
      } catch (err) {
        console.warn("Supabase追加失敗 (ローカルに保存完了):", err);
      }
      showToast("新しい食材を追加しました");
    }
    setEditingItem(null); 
    setIsAdding(false); 
    onComplete();
    setForm({ name: '', min: 5, unit: 'kg', category: '肉類', stock: 0 });
  };

  const deleteItemConfirmed = async (id: string) => {
    const updated = items.filter(i => i.id !== id);
    setLocalStorage(`inventory_${user.storeName}`, updated);
    try {
      await supabase.from('inventory').delete().eq('id', id);
    } catch (err) {
      console.warn("Supabase削除失敗 (ローカルに保存完了):", err);
    }
    onComplete();
    showToast("食材を削除しました");
  };

  const filteredItems = (items || []).filter(i => i.name.toLowerCase().includes(search.toLowerCase()));

  return (
    <div className="space-y-6 text-left text-[#1A1A1A]">
      <div className="flex justify-between items-center px-1">
        <h1 className="text-2xl font-bold tracking-tight">在庫一覧</h1>
        <div className="flex items-center gap-2">
          <button 
            onClick={() => exportToCSV(filteredItems, "inventory_list", ["食材名", "現在在庫", "基準(min)", "管理単位", "分類", "店舗名"], ["name", "stock", "min", "unit", "category", "store"])}
            className="bg-white border border-gray-100 hover:border-gray-200 text-xs text-gray-700 hover:bg-gray-50 px-4 py-2.5 rounded-full font-semibold flex items-center gap-1.5 shadow-sm active:scale-95 transition-all cursor-pointer"
          >
            <FileDown size={14} className="text-gray-500" />
            <span>CSV出力</span>
          </button>
          <button onClick={()=>{ setEditingItem(null); setForm({name:'', min:5, unit:'kg', category:'肉類', stock:0}); setIsAdding(true); }} className="bg-blue-600 hover:bg-blue-700 text-white px-5 py-2.5 rounded-full text-sm font-semibold shadow-sm transition-colors">＋ 新規追加</button>
        </div>
      </div>

      {isAdding && (
        <div className="bg-white p-6 rounded-3xl border border-gray-100 shadow-xl animate-in zoom-in-95">
          <div className="flex justify-between items-center mb-6">
            <h3 className="font-bold text-lg">食材の登録・修正</h3>
            <button onClick={()=>setIsAdding(false)} className="p-2 bg-gray-50 hover:bg-gray-100 rounded-full text-gray-400 transition-colors"><X size={20}/></button>
          </div>
          <form onSubmit={saveItem} className="space-y-5">
            <input className="w-full bg-gray-50 focus:bg-white p-4 rounded-2xl border border-gray-100 focus:border-blue-500 outline-none font-semibold text-[#1A1A1A] transition-all" value={form.name} onChange={e=>setForm({...form, name: e.target.value})} placeholder="食材名" required />
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-gray-400 uppercase">最小目途</label>
                <input className="w-full bg-gray-50 focus:bg-white p-4 rounded-xl border border-gray-100 focus:border-blue-500 outline-none font-semibold text-[#1A1A1A] transition-all" type="number" step="0.1" value={form.min} onChange={e=>setForm({...form, min: parseFloat(e.target.value) || 0})} />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-gray-400 uppercase">単位</label>
                <select className="w-full bg-gray-50 focus:bg-white p-4 rounded-xl border border-gray-100 focus:border-blue-500 outline-none font-semibold text-[#1A1A1A] transition-all" value={form.unit || ''} onChange={e=>setForm({...form, unit: e.target.value})}>
                  {UNITS.map(u => <option key={u} value={u}>{u}</option>)}
                </select>
              </div>
            </div>
            <div className="space-y-1">
              <label className="text-[10px] font-bold text-gray-400 uppercase">カテゴリー</label>
              <select className="w-full bg-gray-50 focus:bg-white p-4 rounded-xl border border-gray-100 focus:border-blue-500 outline-none font-semibold text-[#1A1A1A] transition-all" value={form.category || ''} onChange={e=>setForm({...form, category: e.target.value})}>
                {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            {editingItem && (
              <div className="bg-blue-50/50 p-4 rounded-2xl border border-blue-50 text-center">
                <label className="text-xs font-bold text-blue-800 uppercase block mb-1">実在庫を直接修正</label>
                <input className="w-full bg-white p-4 rounded-xl outline-none font-bold text-blue-600 text-center text-2xl shadow-inner border border-blue-105" type="number" step="0.1" value={form.stock} onChange={e=>setForm({...form, stock: parseFloat(e.target.value) || 0})} />
              </div>
            )}
            <button type="submit" className="w-full bg-blue-600 hover:bg-blue-700 text-white py-5 rounded-2xl font-bold shadow-sm transition-colors">保存して反映</button>
          </form>
        </div>
      )}

      <div className="relative">
        <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" size={18}/>
        <input className="w-full bg-white rounded-2xl p-4 pl-12 shadow-sm border border-gray-100 outline-none focus:ring-2 ring-blue-500/5 transition text-[#1A1A1A]" placeholder="食材を検索..." value={search} onChange={e=>setSearch(e.target.value)} />
      </div>
      
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {filteredItems.map(i => (
          <div key={i.id} className={`bg-white p-6 rounded-3xl shadow-sm border transition-all hover:shadow-md hover:border-gray-200 flex justify-between items-center border-l-4 ${i.stock < i.min ? 'border-l-red-500 bg-red-50/20' : 'border-l-blue-600 bg-white'}`}>
            <div className="space-y-1 flex-1 text-left">
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-[#1A1A1A] text-lg">{i.name}</h3>
                <span className="text-[10px] bg-gray-100 text-gray-500 px-2 py-0.5 rounded font-black uppercase">{i.category}</span>
              </div>
              <p className="text-[10px] text-gray-400 font-bold uppercase tracking-widest">目途: {i.min}{i.unit}</p>
              <div className="flex gap-4 pt-3">
                <button onClick={()=>{setEditingItem(i); setForm({name:i.name, min:i.min, unit:i.unit, category:i.category, stock:i.stock}); setIsAdding(true);}} className="text-blue-500 hover:text-blue-700 flex items-center gap-1.5 text-xs font-black uppercase"><Edit2 size={14}/> 編集</button>
                <button onClick={()=>setDeletingId(i.id)} className="text-gray-400 hover:text-red-600 flex items-center gap-1.5 text-xs font-black uppercase transition-all"><Trash2 size={14}/> 削除</button>
              </div>
            </div>
            <div className="text-right space-y-3">
              <div className={`font-mono text-2xl font-black ${i.stock < i.min ? 'text-red-500' : 'text-[#1A1A1A]'}`}>{i.stock}<span className="text-[10px] ml-1 font-sans text-gray-400 font-bold uppercase">{i.unit}</span></div>
              <div className="flex bg-gray-50 rounded-xl border border-gray-100 p-1 shadow-inner">
                <button onClick={()=>updateStock(i.id, -1)} className="p-1 text-gray-400 hover:text-gray-800 transition-colors"><Minus size={18}/></button>
                <div className="w-px bg-gray-200 mx-1"></div>
                <button onClick={()=>updateStock(i.id, 1)} className="p-1 text-gray-400 hover:text-gray-800 transition-colors"><Plus size={18}/></button>
              </div>
            </div>
          </div>
        ))}
      </div>

      <CustomConfirmDialog 
        isOpen={!!deletingId}
        title="食材の削除確認"
        message="この食材を在庫リストから完全に削除します。この操作は取り消せません。本当によろしいですか？"
        onConfirm={() => {
          if (deletingId) {
            deleteItemConfirmed(deletingId);
            setDeletingId(null);
          }
        }}
        onCancel={() => setDeletingId(null)}
      />
    </div>
  );
}

// ==========================================
// 🛠 部品コンポーネント (RecipeView)
// ==========================================

interface RecipeViewProps {
  user: User;
  items: InventoryItem[];
  onComplete: () => void;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
  exportToCSV: (data: any[], filename: string, headers: string[], keys: string[]) => void;
}

function RecipeView({ user, items, onComplete, showToast, exportToCSV }: RecipeViewProps) {
  const [recipes, setRecipes] = useState<[string, RecipeIngredient[]][]>([]); 
  const [isAdding, setIsAdding] = useState(false); 
  const [menuName, setMenuName] = useState(''); 
  const [ingredientRows, setIngredientRows] = useState<IngredientRow[]>([{ ingredient_name: '', amount: 0, unit: 'g' }]);
  const [deletingMenu, setDeletingMenu] = useState<string | null>(null);

  const downloadRecipes = () => {
    const flat = recipes.flatMap(([name, rows]) =>
      rows.map(r => ({
        menu_name: name,
        ingredient_name: r.ingredient_name,
        amount_per_sale: r.amount_per_sale,
        unit: r.unit
      }))
    );
    exportToCSV(flat, "recipe_books", ["メニュー料理名", "使用必要食材名", "販売1食あたり所要量", "材料単位"], ["menu_name", "ingredient_name", "amount_per_sale", "unit"]);
  };

  const fetchRecipes = async () => { 
    try {
      const { data, error } = await supabase.from('recipes').select('*').eq('store', user.storeName).order('menu_name'); 
      if (error) throw error;
      if (data) { 
        const grouped = (data as RecipeIngredient[]).reduce((acc: { [key: string]: RecipeIngredient[] }, curr) => { 
          if (!acc[curr.menu_name]) acc[curr.menu_name] = []; 
          acc[curr.menu_name].push(curr); 
          return acc; 
        }, {}); 
        const entries = Object.entries(grouped);
        setRecipes(entries); 
        setLocalStorage(`recipes_${user.storeName}`, data);
      } 
    } catch (e) {
      console.warn("Supabaseからのレシピ取得失敗。ローカルデータを使用します:", e);
      const local = getLocalStorage<RecipeIngredient[]>(`recipes_${user.storeName}`, []);
      const grouped = local.reduce((acc: { [key: string]: RecipeIngredient[] }, curr) => { 
        if (!acc[curr.menu_name]) acc[curr.menu_name] = []; 
        acc[curr.menu_name].push(curr); 
        return acc; 
      }, {}); 
      setRecipes(Object.entries(grouped));
    }
  };

  useEffect(() => { fetchRecipes(); }, [user.storeName]);

  const saveRecipe = async () => { 
    if (!menuName) return showToast('料理名を入力してください', 'error'); 
    
    const newRecords = ingredientRows.filter(r => r.ingredient_name).map(r => ({ 
      menu_name: menuName, 
      ingredient_name: r.ingredient_name, 
      amount_per_sale: r.amount, 
      unit: r.unit, 
      store: user.storeName 
    }));
    
    const localAll = getLocalStorage<RecipeIngredient[]>(`recipes_${user.storeName}`, [])
      .filter(r => r.menu_name !== menuName);
    const updatedAll = [...localAll, ...newRecords];
    
    setLocalStorage(`recipes_${user.storeName}`, updatedAll);
    
    const grouped = updatedAll.reduce((acc: { [key: string]: RecipeIngredient[] }, curr) => { 
      if (!acc[curr.menu_name]) acc[curr.menu_name] = []; 
      acc[curr.menu_name].push(curr); 
      return acc; 
    }, {}); 
    setRecipes(Object.entries(grouped));
    
    try {
      await supabase.from('recipes').delete().eq('menu_name', menuName).eq('store', user.storeName); 
      await supabase.from('recipes').insert(newRecords); 
    } catch (err) {
      console.warn("Supabaseへのレシピ保存失敗 (ローカルに保存完了):", err);
    }
    
    showToast(`「${menuName}」のレシピを保存しました`);
    setMenuName(''); 
    setIngredientRows([{ ingredient_name: '', amount: 0, unit: 'g' }]); 
    setIsAdding(false); 
    fetchRecipes(); 
  };

  const deleteRecipeConfirmed = async (name: string) => {
    const local = getLocalStorage<RecipeIngredient[]>(`recipes_${user.storeName}`, []);
    const updated = local.filter(r => r.menu_name !== name);
    setLocalStorage(`recipes_${user.storeName}`, updated);
    
    const grouped = updated.reduce((acc: { [key: string]: RecipeIngredient[] }, curr) => { 
      if (!acc[curr.menu_name]) acc[curr.menu_name] = []; 
      acc[curr.menu_name].push(curr); 
      return acc; 
    }, {}); 
    setRecipes(Object.entries(grouped));

    try {
      await supabase.from('recipes').delete().eq('menu_name', name).eq('store', user.storeName);
    } catch (err) {
      console.warn("Supabase削除失敗 (ローカルに保存完了):", err);
    }
    showToast(`「${name}」のレシピを削除しました`);
  };

  return (
    <div className="space-y-6 text-left text-[#1A1A1A]">
      <div className="flex justify-between items-center px-1 font-bold">
        <h1 className="text-2xl font-bold tracking-tight">レシピ管理</h1>
        <div className="flex items-center gap-2">
          <button 
            onClick={downloadRecipes}
            className="bg-white border border-gray-100 hover:border-gray-200 text-xs text-gray-700 hover:bg-gray-50 px-4 py-2.5 rounded-full font-semibold flex items-center gap-1.5 shadow-sm active:scale-95 transition-all cursor-pointer"
          >
            <FileDown size={14} className="text-gray-500" />
            <span>レシピCSV出力</span>
          </button>
          <button onClick={()=>{ setMenuName(''); setIngredientRows([{ ingredient_name: '', amount: 0, unit: 'g' }]); setIsAdding(true); }} className="bg-blue-600 hover:bg-blue-700 text-white px-5 py-2.5 rounded-full text-sm font-semibold shadow-sm flex items-center gap-2 transition-colors">＋ 新規作成</button>
        </div>
      </div>

      {isAdding && (
        <div className="bg-white p-6 rounded-3xl shadow-xl border border-gray-100 animate-in slide-in-from-bottom duration-300 text-left">
          <div className="flex justify-between items-center mb-6">
            <h3 className="font-bold text-lg">レシピの構成</h3>
            <button onClick={()=>setIsAdding(false)} className="text-gray-400 p-2 bg-gray-50 hover:bg-gray-100 rounded-full transition-colors"><X size={20}/></button>
          </div>
          <div className="space-y-6 text-left">
            <input className="w-full bg-gray-50 focus:bg-white p-4 rounded-2xl border border-gray-100 focus:border-blue-500 outline-none text-lg font-bold text-center text-[#1A1A1A] transition-all" placeholder="料理の名前" value={menuName} onChange={e=>setMenuName(e.target.value)} />
            <div className="space-y-4 text-left">
              {ingredientRows.map((row, index) => (
                <div key={index} className="flex flex-col md:flex-row gap-3 p-4 bg-gray-50 rounded-2xl border border-gray-100 text-left">
                  <select className="flex-[3] bg-white p-3 rounded-xl border border-gray-100 outline-none font-semibold text-[#1A1A1A] text-left" value={row.ingredient_name || ''} onChange={e=>{ 
                    const newRows = [...ingredientRows]; 
                    newRows[index].ingredient_name = e.target.value; 
                    setIngredientRows(newRows); 
                  }}>
                    <option value="">材料を選択</option>
                    {(items || []).map(i => <option key={i.id} value={i.name}>{i.name}</option>)}
                  </select>
                  <div className="flex-[2] flex items-center gap-2 text-left">
                    <input className="w-24 bg-white p-3 rounded-xl border border-gray-100 outline-none font-bold text-blue-600 text-center" type="number" step="0.001" value={row.amount} onChange={e=>{ 
                      const newRows = [...ingredientRows]; 
                      newRows[index].amount = parseFloat(e.target.value) || 0; 
                      setIngredientRows(newRows); 
                    }} />
                    <select className="bg-white p-3 rounded-xl border border-gray-100 outline-none text-xs font-bold text-gray-500 uppercase" value={row.unit || ''} onChange={e=>{ 
                      const newRows = [...ingredientRows]; 
                      newRows[index].unit = e.target.value; 
                      setIngredientRows(newRows); 
                    }}>
                      {UNITS.map(u => <option key={u} value={u}>{u}</option>)}
                    </select>
                    <button onClick={()=>setIngredientRows(ingredientRows.filter((_, i) => i !== index))} className="p-2 text-gray-400 hover:text-red-500 transition-colors">
                      <Trash2 size={20}/>
                    </button>
                  </div>
                </div>
              ))}
              <button onClick={()=>setIngredientRows([...ingredientRows, { ingredient_name: '', amount: 0, unit: 'g' }])} className="w-full py-4 border-2 border-dashed border-gray-200 rounded-2xl text-gray-400 font-semibold hover:bg-gray-50/50 hover:text-gray-600 hover:border-gray-350 flex items-center justify-center gap-2 tracking-tight transition text-left">＋ 材料を追加</button>
            </div>
            <button onClick={saveRecipe} className="w-full bg-blue-600 hover:bg-blue-700 text-white py-5 rounded-2xl font-bold shadow-sm transition-colors">レシピを保存する</button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 text-left">
        {recipes.map(([name, contents]) => (
          <div key={name} className="bg-white p-6 rounded-3xl border border-gray-100 shadow-sm flex flex-col md:flex-row justify-between gap-4 group transition-all hover:shadow-md hover:border-gray-200">
            <div className="space-y-3 flex-1 text-left text-[#1A1A1A]">
              <div className="flex items-center gap-4 text-left">
                <h2 className="text-xl font-bold tracking-tight text-[#1A1A1A]">{name}</h2>
                <button onClick={()=>{ 
                  setMenuName(name); 
                  setIngredientRows(contents.map(c => ({ ingredient_name: c.ingredient_name, amount: c.amount_per_sale, unit: c.unit }))); 
                  setIsAdding(true); 
                }} className="text-blue-500 hover:text-blue-700 font-bold text-[10px] flex items-center gap-1 uppercase border border-blue-50 px-2 py-1 rounded-md transition-all tracking-normal">
                  <Edit2 size={10}/> 編集
                </button>
              </div>
              <div className="flex flex-wrap gap-2 pt-1 font-sans">
                {contents.map((c, idx) => (
                  <span key={idx} className="bg-gray-50 text-gray-600 px-3 py-1 rounded-full text-[10px] font-bold border border-gray-100 flex items-center gap-2 uppercase tracking-normal">
                    {c.ingredient_name}
                    <span className="bg-blue-600 text-white px-1.5 py-0.5 rounded-md font-mono tracking-normal">{c.amount_per_sale}{c.unit}</span>
                  </span>
                ))}
              </div>
            </div>
            <button onClick={()=>setDeletingMenu(name)} className="text-gray-300 hover:text-red-500 p-2 transition-colors self-end md:self-center">
              <Trash2 size={18}/>
            </button>
          </div>
        ))}
      </div>

      <CustomConfirmDialog 
        isOpen={!!deletingMenu}
        title="レシピの削除確認"
        message={`「${deletingMenu}」のレシピ構成データを完全に削除します。よろしいですか？`}
        onConfirm={() => {
          if (deletingMenu) {
            deleteRecipeConfirmed(deletingMenu);
            setDeletingMenu(null);
          }
        }}
        onCancel={() => setDeletingMenu(null)}
      />
    </div>
  );
}

// ==========================================
// 🛠 部品コンポーネント (StatCard)
// ==========================================

interface StatCardProps {
  label: string;
  value: string;
  unit?: string;
  icon: React.ReactNode;
  bg?: string;
  textColor?: string;
}

function StatCard({ label, value, unit="", icon, bg="bg-white", textColor="text-[#1A1A1A]" }: StatCardProps) {
  return (
    <div className={`${bg} p-6 rounded-3xl border border-gray-100 flex flex-col justify-between h-32 shadow-sm text-left transition-all hover:shadow-md`}>
      <div className="flex justify-between items-start text-gray-400 uppercase text-[10px] font-bold tracking-wider">
        {label} {icon}
      </div>
      <div className="flex items-baseline gap-1 font-bold">
        <div className={`text-2xl font-black ${textColor}`}>{value}</div>
        <span className="text-[10px] text-gray-400 font-bold uppercase">{unit}</span>
      </div>
    </div>
  );
}

// ==========================================
// 🛠 部品コンポーネント (NavBtn 等)
// ==========================================

interface NavBtnProps {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
  badge?: number;
}

function NavBtn({ active, onClick, icon, label, badge = 0 }: NavBtnProps) {
  return (
    <button onClick={onClick} className={`w-full flex items-center gap-4 px-5 py-4 rounded-2xl font-bold transition-all ${active ? 'bg-gray-100 text-blue-600 shadow-sm border border-gray-250/20' : 'text-gray-500 hover:bg-gray-50'}`}>
      {icon}
      <span className="text-sm font-semibold">{label}</span>
      {badge > 0 && <span className="ml-auto bg-red-500 text-white text-[10px] w-5 h-5 rounded-full flex items-center justify-center font-bold animate-pulse">{badge}</span>}
    </button>
  );
}

interface MobileTabProps {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
  badge?: number;
}

function MobileTab({ active, onClick, icon, label, badge = 0 }: MobileTabProps) {
  return (
    <button onClick={onClick} className={`relative flex flex-col items-center gap-1 flex-1 transition-all ${active ? 'text-blue-600 scale-105' : 'text-gray-400'}`}>
      <div className="relative text-center mx-auto">
        {icon}
        {badge > 0 && <span className="absolute -top-1 -right-2 bg-red-500 text-white text-[8px] w-4 h-4 rounded-full flex items-center justify-center font-bold">{badge}</span>}
      </div>
      <span className="text-[10px] font-semibold">{label}</span>
    </button>
  );
}

interface MenuOptionProps {
  onClick: () => void;
  icon: React.ReactElement;
  label: string;
}

function MenuOption({ onClick, icon, label }: MenuOptionProps) {
  return (
    <button onClick={onClick} className="flex flex-col items-center gap-3 p-5 bg-white rounded-3xl border border-gray-100 hover:border-blue-100 hover:shadow-md active:scale-95 transition shadow-sm text-center">
      <div className="text-gray-700">{React.cloneElement(icon, { size: 28 })}</div>
      <span className="text-[11px] font-semibold text-gray-600 uppercase tracking-wider">{label}</span>
    </button>
  );
}

// ==========================================
// 🛠 部品コンポーネント (LoginPage)
// ==========================================

interface LoginPageProps {
  onLogin: (user: User) => void;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

function LoginPage({ onLogin, showToast }: LoginPageProps) {
  const [id, setId] = useState(''); 
  const [pass, setPass] = useState('');
  const [loginError, setLoginError] = useState('');
  
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault(); 
    setLoginError('');
    const found = CREDENTIALS.find(u => u.id === id && u.pass === pass); 
    if (found) {
      onLogin({ id: found.id, storeName: found.storeName, displayName: found.displayName }); 
      showToast(`${found.displayName}としてログインしました。お疲れ様です！`, 'success');
    } else {
      setLoginError("IDまたはパスワードが正しくありません"); 
    }
  };

  return (
    <div className="h-screen w-screen flex items-center justify-center bg-[#F9FAFB] p-6 font-sans text-[#1A1A1A]">
      <div className="w-full max-w-sm space-y-10 animate-in zoom-in duration-500 text-center">
        <div className="space-y-2 text-center">
          <div className="inline-flex bg-blue-600 rounded-2xl p-3 text-white justify-center items-center shadow-lg shadow-blue-500/10 mb-2">
            <Utensils size={36} />
          </div>
          <h1 className="text-3xl font-bold tracking-tight text-[#1A1A1A]">
            STOCKMASTER
          </h1>
          <p className="text-gray-400 text-xs font-semibold uppercase tracking-wider">丁寧で正確、かつ雑に便利</p>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4 text-left pt-2">
          {loginError && (
            <div className="p-4 bg-red-50 border border-red-100 text-red-800 text-sm font-semibold rounded-2xl animate-in fade-in duration-200 text-center">
              ⚠️ {loginError}
            </div>
          )}
          <input className="w-full bg-white rounded-2xl p-5 border border-gray-100 outline-none focus:ring-4 ring-blue-500/5 focus:border-blue-500 transition shadow-sm font-semibold text-[#1A1A1A] placeholder-gray-400" placeholder="STORE ID" value={id} onChange={e=>setId(e.target.value)} required />
          <input className="w-full bg-white rounded-2xl p-5 border border-gray-100 outline-none focus:ring-4 ring-blue-500/5 focus:border-blue-500 transition shadow-sm font-semibold text-[#1A1A1A] placeholder-gray-400" type="password" placeholder="PASSWORD" value={pass} onChange={e=>setPass(e.target.value)} required />
          <button type="submit" className="w-full bg-blue-600 hover:bg-blue-700 text-white py-5 rounded-2xl font-bold text-lg shadow-md hover:shadow-lg transition">
            ログイン
          </button>
        </form>
      </div>
    </div>
  );
}

// =========================// ==========================================
// 🛠 部品コンポーネント (OrderView)
// ==========================================

interface OrderViewProps {
  lowStock: InventoryItem[];
  user: User;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
  exportToCSV: (data: any[], filename: string, headers: string[], keys: string[]) => void;
}

function OrderView({ lowStock, user, showToast, exportToCSV }: OrderViewProps) {
  const [isSending, setIsSending] = useState(false);

  const downloadOrders = () => {
    const data = lowStock.map(i => {
      const missing = Math.max(0, parseFloat((i.min - i.stock).toFixed(2)));
      return {
        name: i.name,
        stock: i.stock,
        min: i.min,
        missing: missing,
        unit: i.unit,
        category: i.category
      };
    });
    exportToCSV(data, "order_requirements_list", ["品名", "現在庫高", "アラート閾値(min)", "目標不足分(推奨発注量)", "単位", "分類"], ["name", "stock", "min", "missing", "unit", "category"]);
  };

  // 発注メールフォーム用状態
  const [supplierName, setSupplierName] = useState('〇〇食材株式会社');
  const [orderItem, setOrderItem] = useState(lowStock[0]?.name || '');
  const [orderQty, setOrderQty] = useState(lowStock[0] ? Math.max(0, parseFloat((lowStock[0].min - lowStock[0].stock).toFixed(2))).toString() : '');
  const [orderUnit, setOrderUnit] = useState(lowStock[0]?.unit || 'kg');
  const [requestedDeliveryDate, setRequestedDeliveryDate] = useState('');

  // 低在庫アイテムが変化したときに初期値を同期
  useEffect(() => {
    if (lowStock.length > 0 && !orderItem) {
      const firstItem = lowStock[0];
      setOrderItem(firstItem.name);
      const missing = Math.max(0, parseFloat((firstItem.min - firstItem.stock).toFixed(2)));
      setOrderQty(missing.toString());
      setOrderUnit(firstItem.unit);
    }
  }, [lowStock]);

  const handleItemSelect = (itemName: string) => {
    setOrderItem(itemName);
    const found = lowStock.find(i => i.name === itemName);
    if (found) {
      const missing = Math.max(0, parseFloat((found.min - found.stock).toFixed(2)));
      setOrderQty(missing.toString());
      setOrderUnit(found.unit);
    }
  };

  const send = async () => { 
    if (lowStock.length === 0) return;
    setIsSending(true);
    try { 
      const resp = await fetch("/api/send-line", { 
        method: "POST", 
        headers: { "Content-Type": "application/json" }, 
        body: JSON.stringify({ storeName: user.storeName, lowStockItems: lowStock }) 
      }); 
      
      if (resp.ok) {
        showToast("LINE公式アカウントへの通知を送信しました！", "success"); 
      } else {
        const errInfo = await resp.json().catch(() => ({}));
        if (errInfo.error === "LINE_CREDENTIALS_MISSING") {
          showToast("【LINE設定エラー】LINE_CHANNEL_ACCESS_TOKEN または LINE_USER_ID が未設定です。Settingsから設定してください。", "error");
        } else {
          showToast(`通知の送信に失敗しました: ${errInfo.message || errInfo.error || "サーバーエラー"}`, "error");
        }
      }
    } catch (err) { 
      showToast("通知の送信中に network エラーが発生しました。", "error"); 
    } finally {
      setIsSending(false);
    }
  };

  // 取引先宛て発注メール下書きの生成ロジック
  const getDraftEmail = () => {
    const subject = `【発注依頼】${user.storeName}より：食材発注のご連絡`;
    
    const lines = [
      `${supplierName}`,
      "ご担当者様",
      "",
      "いつも大変お世話になっております。",
      `${user.storeName} の発注担当でございます。`,
      "",
      "下記のとおり発注いたしますので、ご手配のほど何卒よろしくお願い申し上げます。",
      "",
      "記",
      "",
      "【発注内容】",
      `・品名：${orderItem || '（未選択）'}`,
      `・数量：${orderQty || '0'}${orderUnit}`,
      "",
      "【希望納期】",
      `・${requestedDeliveryDate ? requestedDeliveryDate : '最短での納品を希望いたします。'}`,
      "",
      "以上",
      "",
      "何卒よろしくお願い申し上げます。"
    ];

    return { subject, body: lines.join("\n") };
  };

  const { subject: mailSubject, body: mailBody } = getDraftEmail();
  const mailtoUrl = `mailto:?subject=${encodeURIComponent(mailSubject)}&body=${encodeURIComponent(mailBody)}`;

  return (
    <div className="space-y-8 text-[#1A1A1A] animate-in slide-in-from-right duration-500 text-left px-1 pb-16">
      
      {/* ページヘッダー */}
      <div className="flex justify-between items-center font-bold pb-2 border-b border-gray-100">
        <div>
          <h1 className="text-2xl font-black tracking-tight flex items-center gap-2">
            🛒 自動発注・通知
          </h1>
          <p className="text-[10px] text-gray-400 mt-0.5">
            不足食材の一覧確認と、LINE通知・仕入れメール下書き作成ができます
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button 
            onClick={downloadOrders}
            disabled={lowStock.length === 0}
            className="bg-white border border-gray-100 hover:border-gray-200 disabled:bg-gray-50 disabled:text-gray-405 text-gray-700 font-semibold text-xs px-4 py-2.5 rounded-xl flex items-center gap-1.5 shadow-sm active:scale-95 transition-all cursor-pointer"
          >
            <FileDown size={14} className="text-gray-500 hover:text-gray-700" />
            <span>発注要求CSV</span>
          </button>
          <button 
            onClick={send} 
            disabled={isSending || lowStock.length === 0} 
            className="bg-[#06C755] hover:bg-[#05B34C] disabled:bg-gray-200 text-white font-bold text-xs px-4 py-2.5 rounded-xl flex items-center gap-1.5 shadow-sm hover:shadow active:scale-95 transition-all select-none"
          >
            {isSending ? <Loader2 className="animate-spin" size={14} /> : <Send size={14} />}
            <span>LINEアラート一斉配信</span>
          </button>
        </div>
      </div>

      <div className="grid lg:grid-cols-12 gap-8">
        {/* 左カラム：不足食材リスト＆メール作成 */}
        <div className="lg:col-span-7 space-y-6">
          <div className="space-y-1.5">
            <h2 className="text-sm font-black text-gray-400 uppercase tracking-wider flex items-center gap-1.5">
              <span>⚠️ 不足中の食材（基準値以下）</span>
              {lowStock.length > 0 && (
                <span className="bg-red-500 text-white text-[9px] px-1.5 py-0.5 rounded-full font-bold">
                  {lowStock.length}
                </span>
              )}
            </h2>
            <p className="text-[10px] text-gray-400">
              タップすると、下の発注メール作成フォームに自動入力されます
            </p>
          </div>

          <div className="space-y-3 max-h-80 overflow-y-auto pr-1">
            {lowStock.length === 0 ? (
              <div className="bg-slate-50 p-8 rounded-3xl border border-gray-150/70 text-center font-bold text-gray-400 text-xs">
                🎉 すべての食材在庫が適正基準を満たしています。
              </div>
            ) : (
              lowStock.map(i => (
                <div key={i.id} className="bg-white border-l-4 border-l-red-500 p-5 rounded-3xl flex justify-between items-center shadow-sm border border-gray-100/80 hover:shadow-md transition-all group cursor-pointer" onClick={() => handleItemSelect(i.name)}>
                  <div className="space-y-1">
                    <p className="font-bold text-md text-[#1A1A1A] group-hover:text-blue-600 transition-colors">{i.name}</p>
                    <p className="text-xs text-red-500 font-bold tracking-tight">
                      不足: <span className="underline font-mono text-sm font-extrabold">{(i.min - i.stock).toFixed(2)}</span>{i.unit}
                    </p>
                  </div>
                  <div className="text-right flex flex-col justify-center">
                    <span className="text-xs text-gray-400 font-bold block">現在高</span>
                    <span className="font-mono text-xl font-extrabold text-red-500">
                      {i.stock}
                      <span className="text-[10px] ml-1 font-sans text-gray-400 font-bold uppercase">{i.unit}</span>
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
          {/* 取引先宛て発注メール作成カード */}
          <div className="bg-white rounded-[2rem] border border-gray-100 p-6 shadow-sm space-y-5">
            <div className="flex items-center gap-2.5 pb-3 border-b border-gray-50">
              <div className="p-2 bg-blue-50 text-blue-600 rounded-xl">
                <Mail size={18} />
              </div>
              <div>
                <h3 className="font-bold text-sm text-[#1A1A1A]">📝 仕入れ先への発注メール作成</h3>
                <p className="text-[10px] text-gray-400 mt-0.5">簡単な入力のみで、取引先（ベンダー）にそのまま送付できるメールを作成します</p>
              </div>
            </div>

            <div className="space-y-4 text-xs">
              <div>
                <label className="font-bold text-gray-500 block mb-1.5">仕入れ先会社（業者名）</label>
                <input 
                  className="w-full bg-slate-50 border border-gray-100 rounded-xl p-3 outline-none focus:ring-2 focus:ring-blue-500/20 font-semibold" 
                  value={supplierName} 
                  onChange={e => setSupplierName(e.target.value)} 
                  placeholder="例：〇〇食材株式会社"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-gray-500 block mb-1.5">発注食材名</label>
                  <div className="relative">
                    <input 
                      className="w-full bg-slate-50 border border-gray-100 rounded-xl p-3 outline-none focus:ring-2 focus:ring-blue-500/20 font-semibold text-left" 
                      value={orderItem} 
                      onChange={e => setOrderItem(e.target.value)} 
                      placeholder="例：たまねぎ"
                    />
                    {lowStock.length > 0 && (
                      <select 
                        className="absolute right-2 top-2 bg-white/90 border border-gray-150 text-[10px] rounded px-1.5 py-1 font-bold text-gray-550 shadow-sm"
                        onChange={e => handleItemSelect(e.target.value)}
                        value={orderItem || ''}
                      >
                        <option value="">（不足から選択）</option>
                        {lowStock.map(itm => (
                          <option key={itm.id} value={itm.name}>{itm.name}</option>
                        ))}
                      </select>
                    )}
                  </div>
                </div>

                <div>
                  <label className="font-bold text-gray-500 block mb-1.5">発注数量 & 単位</label>
                  <div className="flex gap-1.5">
                    <input 
                      className="flex-1 bg-slate-50 border border-gray-100 rounded-xl p-3 outline-none focus:ring-2 focus:ring-blue-500/20 font-semibold" 
                      value={orderQty} 
                      onChange={e => setOrderQty(e.target.value)} 
                      placeholder="例：10"
                    />
                    <select
                      className="bg-slate-50 border border-gray-100 rounded-xl px-2 outline-none font-semibold text-gray-650"
                      value={orderUnit || ''}
                      onChange={e => setOrderUnit(e.target.value)}
                    >
                      {UNITS.map(u => <option key={u} value={u}>{u}</option>)}
                    </select>
                  </div>
                </div>
              </div>

              <div>
                <label className="font-bold text-gray-500 block mb-1.5">納品希望日（Delivery Date）</label>
                <input 
                  type="date"
                  className="w-full bg-slate-50 border border-gray-100 rounded-xl p-3 outline-none focus:ring-2 focus:ring-blue-500/20 font-semibold text-left" 
                  value={requestedDeliveryDate} 
                  onChange={e => setRequestedDeliveryDate(e.target.value)} 
                />
              </div>

              {/* プレビューエリア */}
              <div className="bg-slate-50 rounded-2xl p-4.5 border border-dashed border-gray-200">
                <div className="flex justify-between items-center mb-2">
                  <span className="text-[10px] text-gray-400 font-extrabold uppercase tracking-wider">📤 作成中の発注書メールプレビュー</span>
                  <button 
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(mailBody);
                      showToast("発注メールの全文をコピーしました！", "success");
                    }}
                    className="text-[10px] text-blue-600 hover:underline font-bold"
                  >
                    文字コピー (Copy)
                  </button>
                </div>
                <div className="bg-white p-3 rounded-lg border border-gray-100 max-h-40 overflow-y-auto font-mono text-[10.5px] text-gray-600 whitespace-pre-wrap leading-relaxed select-all">
                  <strong>件名: {mailSubject}</strong>
                  <hr className="my-2 border-gray-100" />
                  {mailBody}
                </div>
              </div>

              {/* メール送信下書き起動ボタン */}
              <a 
                href={mailtoUrl}
                className="w-full bg-blue-600 hover:bg-blue-700 text-white py-4 rounded-2xl font-bold flex items-center justify-center gap-2 shadow-sm transition-all text-center text-sm active:scale-95 cursor-pointer hover:shadow-lg hover:shadow-blue-500/10"
              >
                <Mail size={16} />
                <span>メーラーを起動して発注メールを送信</span>
              </a>
            </div>
          </div>
        </div>

        {/* 右カラム：LINE公式アカウント配信プレビュー */}
        <div className="lg:col-span-5 space-y-6">
          <div className="space-y-1">
            <h2 className="text-sm font-black text-gray-400 uppercase tracking-wider">💬 LINE配信プレビュー</h2>
            <p className="text-[10px] text-gray-400">ビジネスLINEアカウントから配信される実際の Flex メッセージの構成です</p>
          </div>

          {/* スマホモックアップ風LINEチャット */}
          <div className="bg-slate-100 rounded-[2.5rem] p-4 shadow-inner border border-gray-200/60 max-w-sm mx-auto">
            <div className="bg-[#8CABD0] rounded-[2rem] p-4 min-h-[30rem] flex flex-col justify-start space-y-4">
              
              {/* 日時ヘッダー */}
              <span className="mx-auto text-[9px] bg-slate-400/40 text-white rounded-full px-2.5 py-0.5 font-bold">10:21</span>

              {/* チャット送信元とバブル */}
              <div className="flex items-start gap-2">
                {/* LINEビジネスアイコン代替 */}
                <div className="w-8 h-8 rounded-full bg-slate-800 text-emerald-400 text-[10px] font-black flex items-center justify-center border border-gray-700 shrink-0 select-none">
                  Stk
                </div>
                
                <div className="flex-1 space-y-1">
                  <span className="text-[10px] text-slate-750 font-bold block pl-1">STOCKMASTER公式</span>
                  
                  {/* Flex Message Bubble Mockup */}
                  <div className="bg-white rounded-2xl shadow-md overflow-hidden text-left border border-gray-200">
                    
                    {/* Header Component */}
                    <div className="bg-[#1E293B] p-4 text-[#FFFFFF] border-b border-gray-50">
                      <p className="text-[10px] text-[#10B981] font-black tracking-widest uppercase">STOCKMASTER</p>
                      <h4 className="text-sm font-extrabold mt-0.5 flex items-center gap-1.5">⚠️ 発注アラート (低在庫)</h4>
                    </div>

                    {/* Body Component */}
                    <div className="p-4 space-y-3 bg-white text-xs text-gray-700">
                      <p className="font-extrabold text-[#4B5563] text-[10.5px]">対象店舗: {user.storeName}</p>
                      
                      <div className="border-t border-gray-100 my-1"></div>

                      <div className="space-y-2 max-h-36 overflow-y-auto">
                        {lowStock.length === 0 ? (
                          <p className="text-[10.5px] text-gray-400 font-bold text-center py-2">（現在不足食材はありません）</p>
                        ) : (
                          lowStock.map(itm => (
                            <div key={itm.id} className="space-y-0.5 border-b border-gray-50 pb-1.5">
                              <div className="flex justify-between items-center text-[11.5px]">
                                <span className="font-black text-gray-800 line-clamp-1">{itm.name}</span>
                                <span className="font-extrabold text-[#EF4444] shrink-0 font-mono text-xs">不足: {(itm.min - itm.stock).toFixed(1)}{itm.unit}</span>
                              </div>
                              <span className="text-[10px] text-gray-400 block font-mono">現在: {itm.stock}{itm.unit} / 基準: {itm.min}{itm.unit}</span>
                            </div>
                          ))
                        )}
                      </div>
                    </div>

                    {/* Footer Component with visual button mockups */}
                    <div className="p-3 bg-slate-50 border-t border-gray-100 space-y-2 text-[11.5px]">
                      <div className="bg-blue-600 text-white rounded-lg py-1.5 font-bold text-center active:bg-blue-700 transition cursor-pointer flex items-center justify-center gap-1 text-[11px] select-none">
                        📲 アプリで在庫を確認
                      </div>
                      <a href={mailtoUrl} className="bg-white border border-gray-205 rounded-lg py-1.5 font-bold text-center text-gray-750 active:bg-gray-100 transition cursor-pointer flex items-center justify-center gap-1 text-[11px] select-none shadow-sm block">
                        📧 発注用の下書きを作成する
                      </a>
                      <div className="text-center text-blue-600 font-black py-1 hover:underline cursor-pointer text-[10.5px] select-none block">
                        💬 LINEでスタッフ共有
                      </div>
                    </div>

                  </div>
                </div>
              </div>

            </div>
          </div>



        </div>

      </div>

    </div>
  );
}

// ==========================================
// 🛠 部品コンポーネント (SalesImportView)
// ==========================================

interface SalesImportViewProps {
  user: User;
  items: InventoryItem[];
  onComplete: () => void;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

function SalesImportView({ user, items, onComplete, showToast }: SalesImportViewProps) {
  const [dragActive, setDragActive] = useState(false);

  const handleCSV = (file: File | undefined) => { 
    if(!file) return; 
    Papa.parse(file, { 
      header: true, 
      complete: async (results) => { 
        try {
          const { data: recipes, error } = await supabase.from('recipes').select('*').eq('store', user.storeName); 
          if (error) throw error;
          const currentRecipes = recipes as RecipeIngredient[] || [];

          for (const row of results.data as Record<string, string>[]) { 
            const menu = row['商品名'] || row['Item']; 
            const qty = parseInt(row['数量'] || '0'); 
            if (menu && qty > 0) { 
              const matches = currentRecipes.filter(rcp => rcp.menu_name === menu); 
              for (const rcp of (matches || [])) { 
                const inv = (items || []).find(i => i.name === rcp.ingredient_name && i.store === user.storeName); 
                if (inv) { 
                  const reduction = convertToInventoryUnit(rcp.amount_per_sale, rcp.unit, inv.unit); 
                  const netStock = Math.max(0, parseFloat((inv.stock - (qty * reduction)).toFixed(3)));
                  
                  // ローカル状態を即座に同期
                  const localInv = getLocalStorage<InventoryItem[]>(`inventory_${user.storeName}`, []);
                  const matchLocalIdx = localInv.findIndex(li => li.id === inv.id);
                  if (matchLocalIdx !== -1) {
                    localInv[matchLocalIdx] = { ...localInv[matchLocalIdx], stock: netStock };
                    setLocalStorage(`inventory_${user.storeName}`, localInv);
                  }

                  await supabase.from('inventory').update({ 
                    stock: netStock 
                  }).eq('id', inv.id); 
                } 
              }
              
              // 売上履歴をローカルに即時反映
              const localSales = getLocalStorage<SalesHistory[]>(`sales_${user.storeName}`, []);
              const newSale: SalesHistory = {
                id: 's-' + Date.now() + Math.random().toString(),
                menu_name: menu,
                quantity: qty,
                sales_amount: parseInt(row['売上'] || '0'),
                store: user.storeName
              };
              setLocalStorage(`sales_${user.storeName}`, [newSale, ...localSales]);

              await supabase.from('sales_history').insert([newSale]); 
            } 
          } 
          onComplete(); 
          showToast("売上CSVの取り込みが完了しました！"); 
        } catch (e) {
          console.warn("CSV取り込みのSupabase同期エラー (ローカルに一部反映完了):", e);
          onComplete();
          showToast("売上CSVの取り込みが完了しました (ローカル保存完了)", "info");
        }
      } 
    }); 
  };
  
  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleCSV(e.dataTransfer.files[0]);
    }
  };

  return (
    <div className="space-y-6 text-[#1A1A1A] animate-in fade-in tracking-normal text-left">
      <h1 className="text-2xl font-bold text-left px-1 tracking-tight">売上登録 (CSVインポート)</h1>
      <div 
        onDragEnter={handleDrag}
        onDragOver={handleDrag}
        onDragLeave={handleDrag}
        onDrop={handleDrop}
        className={`bg-white aspect-video rounded-3xl border-2 border-dashed flex flex-col items-center justify-center p-8 space-y-6 shadow-sm transition-all ${dragActive ? 'border-blue-500 bg-blue-50/20' : 'border-gray-200'}`}
      >
        <FileText size={48} className={dragActive ? 'text-blue-500 animate-bounce' : 'text-gray-300'}/>
        <div className="text-center">
          <p className="text-sm font-semibold text-[#1A1A1A]">ファイルをここにドラッグ＆ドロップ</p>
          <p className="text-xs text-gray-400 mt-1 uppercase tracking-wider">または</p>
        </div>
        <button onClick={()=>{
          const el = document.getElementById('csvIn');
          if (el) el.click();
        }} className="bg-blue-600 hover:bg-blue-700 text-white px-10 py-4 rounded-2xl font-bold shadow-md active:scale-95 transition tracking-normal">CSVを選択</button>
        <input id="csvIn" type="file" accept=".csv" className="hidden" onChange={e=>{
          const files = e.target.files;
          if (files && files.length > 0) handleCSV(files[0]);
        }}/>
      </div>
    </div>
  );
}

// ==========================================
// 🛠 部品コンポーネント (OCRScannerView)
// ==========================================

interface OCRScannerViewProps {
  user: User;
  items: InventoryItem[];
  onComplete: () => void;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
  addToSyncQueue: (action: SyncQueueItem['action'], payload: any) => void;
}

function OCRScannerView({ user, items, onComplete, showToast, addToSyncQueue }: OCRScannerViewProps) {
  const [loading, setLoading] = useState(false); 
  const [progressText, setProgressText] = useState(""); 
  const [scannedItems, setScannedItems] = useState<OcrResult[]>([]);
  const [dragActive, setDragActive] = useState(false);

  // ファイルをBase64化してGemini OCR APIを呼び出す
  const handleOCR = async (file: File | undefined) => { 
    if (!file) return; 
    setLoading(true); 
    setProgressText("画像を最適化して Gemini Cloud に送信中...");
    
    try { 
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = async () => {
        const base64Url = reader.result as string;
        setProgressText("Gemini 3.5 が伝票の文字・日本語・内訳表を高度解析中...");
        
        const resp = await fetch("/api/ocr-scan", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            imageBase64: base64Url,
            mimeType: file.type
          })
        });

        if (!resp.ok) {
          throw new Error("Gemini仕入れ解析サーバーでエラーが発生しました。");
        }

        const data = await resp.json();
        if (data && data.items && data.items.length > 0) {
          const mapped: OcrResult[] = data.items.map((it: any) => ({
            item_name: it.item_name || "不明な食材",
            qty: parseFloat(it.qty) || 1,
            unit: it.unit || "個",
            price: parseInt(it.price) || 0,
            supplier: it.supplier || "伝票自動読取",
            delivery_date: it.delivery_date || new Date().toISOString().split('T')[0]
          }));
          setScannedItems(mapped);
          showToast(`仕入れ品を ${mapped.length} 件 自動検出しました。確認して登録してください。`, "success");
        } else {
          showToast("伝票から仕入れ内訳を検出できませんでした。画像が鮮明であることを確認してください。", "error");
        }
        setLoading(false);
      };
    } catch (err: any) { 
      console.error(err);
      showToast("伝票スキャンに失敗しました。詳細: " + (err.message || err), "error"); 
      setLoading(false);
    } 
  };

  const saveAllScanned = async () => {
    if (scannedItems.length === 0) return;
    setLoading(true); 

    try {
      const localInv = [...items];
      
      for (const item of scannedItems) {
        if (!item.item_name.trim()) continue;

        // 既存在庫から同一、または部分一致の商品を照合
        const exist = localInv.find(li => li.name.trim() === item.item_name.trim());

        // 1. 入庫履歴(PurchaseHistory)に登録するオブジェクトの作成
        const newHist: PurchaseHistory = {
          id: 'h-' + Math.random().toString(36).substring(2, 9) + '-' + Date.now(),
          item_name: item.item_name,
          qty: item.qty,
          price: item.price || 0,
          supplier: item.supplier || "自動伝票読取",
          delivery_date: item.delivery_date,
          store: user.storeName
        };

        // キューイング (通信環境に依存せず確実にクラウドへ)
        addToSyncQueue('add_purchase', newHist);

        // 2. 在庫マージ
        if (exist) {
          const nextStock = parseFloat((exist.stock + item.qty).toFixed(2));
          const idx = localInv.findIndex(li => li.id === exist.id);
          if (idx !== -1) {
            localInv[idx] = { 
              ...exist, 
              stock: nextStock, 
              alert_sent: nextStock > exist.min ? false : exist.alert_sent 
            };
          }
          // 同期キューに在庫変動をスタック
          addToSyncQueue('update_stock', { id: exist.id, stock: nextStock, alert_sent: nextStock > exist.min ? false : exist.alert_sent });
        } else {
          // 新規食材としてマージ
          const newInvPayload = {
            name: item.item_name,
            min: 5,
            unit: item.unit || "個",
            category: "野菜",
            stock: item.qty
          };
          addToSyncQueue('add_inventory', newInvPayload);

          // ローカル反映用 temporary item
          localInv.push({
            id: 'local-temp-' + Math.random().toString(36).substring(2, 9),
            ...newInvPayload,
            store: user.storeName,
            alert_sent: false
          });
        }
      }

      // ローカルストレージを即時書き換えてUIに瞬時に出す
      setLocalStorage(`inventory_${user.storeName}`, localInv);
      
      showToast(`伝票内の ${scannedItems.length} 個の商品を一括入庫マージしました！`, "success");
      setScannedItems([]);
      onComplete();
    } catch (e: any) {
      showToast("入庫一括保存の実行中に予期せぬエラーが発生しました。", "error");
    } finally {
      setLoading(false);
    }
  };

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleOCR(e.dataTransfer.files[0]);
    }
  };

  const updateScannedItemField = (index: number, field: keyof OcrResult, value: any) => {
    const updated = [...scannedItems];
    updated[index] = { ...updated[index], [field]: value };
    setScannedItems(updated);
  };

  const deleteScannedItem = (index: number) => {
    setScannedItems(scannedItems.filter((_, i) => i !== index));
    showToast("アイテムを staging から削除しました");
  };

  const addManualScannedRow = () => {
    const newRow: OcrResult = {
      item_name: "手入力アイテム",
      qty: 1,
      unit: "個",
      price: 0,
      supplier: scannedItems[0]?.supplier || "手動追加",
      delivery_date: scannedItems[0]?.delivery_date || new Date().toISOString().split('T')[0]
    };
    setScannedItems([...scannedItems, newRow]);
  };

  return (
    <div className="space-y-6 text-[#1A1A1A] tracking-normal text-left">
      <div className="flex justify-between items-center px-1 font-bold pb-2 border-b border-gray-100">
        <div>
          <h1 className="text-2xl font-black tracking-tight flex items-center gap-2">
            📸 Gemini AI 伝票スキャン
          </h1>
          <p className="text-[10px] text-gray-400 mt-0.5">
            スマートカメラ・納品書を撮影するだけで、品名・数量・金額を一括抽出＆在庫にマージ
          </p>
        </div>
      </div>

      {loading ? (
        <div className="bg-white p-12 rounded-[2rem] border border-gray-100 shadow-sm flex flex-col items-center justify-center space-y-6 min-h-80 animate-in fade-in">
          <Loader2 className="animate-spin text-blue-600" size={56} />
          <div className="text-center space-y-2">
            <h3 className="font-extrabold text-[#1A1A1A] text-lg">AI仕入れ書類解析エンジン</h3>
            <p className="text-xs text-gray-400 font-bold uppercase tracking-widest">{progressText}</p>
          </div>
          <div className="w-56 h-1.5 bg-gray-100 rounded-full overflow-hidden">
            <div className="h-full bg-blue-600 animate-pulse" style={{ width: '80%' }}></div>
          </div>
        </div>
      ) : scannedItems.length === 0 ? (
        <div 
          onDragEnter={handleDrag}
          onDragOver={handleDrag}
          onDragLeave={handleDrag}
          onDrop={handleDrop}
          className={`bg-white aspect-video rounded-[2rem] border-2 border-dashed flex flex-col items-center justify-center p-8 space-y-6 shadow-sm transition-all text-center min-h-80 ${dragActive ? 'border-blue-500 bg-blue-50/20 shadow-md scale-99' : 'border-gray-200'}`}
        >
          <div className="p-4.5 bg-blue-50 text-blue-600 rounded-3xl shrink-0 shadow-inner">
            <Camera size={44} />
          </div>
          <div className="space-y-2 max-w-sm">
            <h3 className="text-[#1A1A1A] font-extrabold text-md md:text-lg">仕入れ伝票や納品書の写真をドラッグ</h3>
            <p className="text-xs text-gray-400 font-medium leading-relaxed">
              スマートフォン等で撮影した仕入れ明細、仕入れ業者からのレシートをここにドラッグするか、下のボタンから選択してください。
            </p>
          </div>
          <div className="flex flex-col sm:flex-row items-center gap-3">
            <button 
              onClick={() => {
                const el = document.getElementById('ocrIn');
                if (el) el.click();
              }} 
              className="bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs px-12 py-4.5 rounded-2xl shadow-sm hover:shadow active:scale-95 transition-all select-none cursor-pointer"
            >
              ファイルを展開する
            </button>
            <input id="ocrIn" type="file" accept="image/*" className="hidden" onChange={e => {
              const files = e.target.files;
              if (files && files.length > 0) handleOCR(files[0]);
            }}/>
          </div>
        </div>
      ) : (
        <div className="space-y-6 animate-in zoom-in-95 text-left text-[#1A1A1A] flex flex-col">
          
          {/* 取込内容の一括確認リスト */}
          <div className="bg-white rounded-[2.5rem] border border-gray-100 p-6 shadow-sm space-y-5">
            <div className="flex justify-between items-center pb-3 border-b border-gray-50 flex-wrap gap-3">
              <div>
                <h3 className="font-extrabold text-sm text-[#1A1A1A]">📊 解析された仕入れ内訳（一時検証エリア）</h3>
                <p className="text-[10px] text-gray-400 mt-0.5">品名が既存在庫と完全一致する場合、自動推薦で在庫を加算処理します</p>
              </div>
              <button 
                onClick={addManualScannedRow} 
                className="bg-gray-50 hover:bg-gray-100 border border-gray-150 text-gray-600 font-semibold text-xs px-3.5 py-2 rounded-xl flex items-center gap-1 active:scale-95 transition-all cursor-pointer"
              >
                ＋ 空行を追加
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-gray-700 border-collapse">
                <thead>
                  <tr className="border-b border-gray-105 text-gray-400 font-extrabold pb-2 uppercase tracking-wider text-[10px]">
                    <th className="py-2.5 px-2">食材品名 (自動/編集可能)</th>
                    <th className="py-2.5 px-2 text-center w-28">入庫数量</th>
                    <th className="py-2.5 px-2 text-center w-20">単位</th>
                    <th className="py-2.5 px-2 text-center w-28">仕入れ価格(円)</th>
                    <th className="py-2.5 px-2">業者/日付</th>
                    <th className="py-2.5 px-2 text-center w-12">消</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {scannedItems.map((item, index) => {
                    const existMatch = items.some(li => li.name.trim() === item.item_name.trim());
                    return (
                      <tr key={index} className="hover:bg-gray-50/50">
                        {/* 食材名 */}
                        <td className="py-3 px-2">
                          <input 
                            className={`w-full bg-slate-50 border rounded-xl p-2.5 text-xs font-semibold ${existMatch ? 'border-emerald-250 text-emerald-900 bg-emerald-50/10' : 'border-gray-100 text-[#1A1A1A]'}`}
                            value={item.item_name}
                            onChange={e => updateScannedItemField(index, 'item_name', e.target.value)}
                          />
                          {existMatch ? (
                            <span className="text-[8.5px] text-emerald-600 font-bold mt-1 block pl-1">✓ 既存在庫にマッピング済み (加算加算)</span>
                          ) : (
                            <span className="text-[8.5px] text-orange-650 font-bold mt-1 block pl-1">✦ 新規追加として新規登録</span>
                          )}
                        </td>
                        
                        {/* 数量 */}
                        <td className="py-3 px-2 text-center">
                          <input 
                            type="number"
                            step="0.01"
                            className="w-full bg-slate-50 border border-gray-100 rounded-xl p-2.5 text-center font-bold text-blue-600"
                            value={item.qty}
                            onChange={e => updateScannedItemField(index, 'qty', parseFloat(e.target.value) || 0)}
                          />
                        </td>
                        
                        {/* 単位 */}
                        <td className="py-3 px-2 text-center">
                          <select 
                            className="bg-slate-50 border border-gray-100 rounded-xl p-2.5 text-center font-semibold text-gray-650 text-xs w-full"
                            value={item.unit}
                            onChange={e => updateScannedItemField(index, 'unit', e.target.value)}
                          >
                            {UNITS.map(u => <option key={u} value={u}>{u}</option>)}
                          </select>
                        </td>

                        {/* 金額 */}
                        <td className="py-3 px-2 text-center">
                          <input 
                            type="number"
                            className="w-full bg-slate-50 border border-gray-100 rounded-xl p-2.5 text-center font-semibold text-gray-650"
                            value={item.price || 0}
                            onChange={e => updateScannedItemField(index, 'price', parseInt(e.target.value) || 0)}
                          />
                        </td>

                        {/* メタ情報 */}
                        <td className="py-3 px-2 space-y-1">
                          <input 
                            className="w-full bg-slate-50 border border-gray-100 rounded-lg p-1.5 text-[10.5px] font-semibold text-gray-550"
                            value={item.supplier}
                            onChange={e => updateScannedItemField(index, 'supplier', e.target.value)}
                            placeholder="仕入先業者"
                          />
                          <input 
                            type="date"
                            className="w-full bg-slate-50 border border-gray-100 rounded-lg p-1 text-[10.5px] font-semibold text-gray-550"
                            value={item.delivery_date}
                            onChange={e => updateScannedItemField(index, 'delivery_date', e.target.value)}
                          />
                        </td>

                        {/* 削除 */}
                        <td className="py-3 px-2 text-center">
                          <button 
                            onClick={() => deleteScannedItem(index)}
                            className="text-gray-300 hover:text-red-500 p-2 transition-colors inline-block"
                          >
                            <Trash2 size={15} />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="flex gap-3 pt-4 border-t border-gray-50 flex-col sm:flex-row">
              <button 
                onClick={() => setScannedItems([])} 
                className="flex-1 bg-gray-50 hover:bg-gray-100 text-gray-700 py-4.5 rounded-2xl text-xs font-semibold transition-colors border border-gray-100 text-center"
              >
                一覧を破棄 (Cancel)
              </button>
              <button 
                onClick={saveAllScanned} 
                className="flex-[2] bg-blue-600 hover:bg-blue-700 text-white font-black text-sm py-4.5 rounded-2xl shadow-sm transition-all active:scale-99 select-none cursor-pointer"
              >
                {scannedItems.length}件の納品情報を一括登録する
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ==========================================
// 🛠 部品コンポーネント (HistoryView)
// ==========================================

interface HistoryViewProps {
  user: User;
  exportToCSV: (data: any[], filename: string, headers: string[], keys: string[]) => void;
}

function HistoryView({ user, exportToCSV }: HistoryViewProps) {
  const [history, setHistory] = useState<PurchaseHistory[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchHistory = async () => {
    try {
      const { data, error } = await supabase
        .from('purchase_history')
        .select('*')
        .eq('store', user.storeName)
        .order('delivery_date', { ascending: false });
      if (error) throw error;
      if (data) {
        setHistory(data as PurchaseHistory[]);
        setLocalStorage(`purchase_history_${user.storeName}`, data);
      }
    } catch (err) {
      console.warn("入庫履歴のSupabase読み込み失敗。ローカル履歴を呼び出します:", err);
      const local = getLocalStorage<PurchaseHistory[]>(`purchase_history_${user.storeName}`, []);
      setHistory(local);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchHistory();
  }, [user.storeName]);

  return (
    <div className="space-y-6 text-[#1A1A1A] text-left animate-in fade-in">
      <div className="flex justify-between items-center px-1">
        <h1 className="text-2xl font-bold tracking-tight">入庫履歴</h1>
        <button 
          onClick={() => exportToCSV(history, "purchase_history_book", ["仕入れ食材・品名", "入庫数量", "価格", "仕入れ日", "仕入れ先(サプライヤー)"], ["item_name", "qty", "price", "delivery_date", "supplier"])}
          disabled={history.length === 0}
          className="bg-white border border-gray-100 hover:border-gray-200 disabled:bg-gray-50 disabled:text-gray-300 text-gray-700 font-semibold text-xs px-4 py-2.5 rounded-full flex items-center gap-1.5 shadow-sm active:scale-95 transition-all cursor-pointer"
        >
          <FileDown size={14} className="text-gray-500" />
          <span>履歴をCSV出力</span>
        </button>
      </div>
      {loading ? (
        <div className="h-48 flex items-center justify-center">
          <Loader2 className="animate-spin text-blue-500" size={32} />
        </div>
      ) : history.length === 0 ? (
        <div className="bg-white p-8 rounded-3xl border border-gray-100 text-center text-gray-400">
          登録された入庫履歴（伝票スキャン等）はありません。
        </div>
      ) : (
        <div className="space-y-3">
          {history.map((h, idx) => (
            <div key={h.id || idx} className="bg-white p-6 rounded-3xl border border-gray-100 shadow-sm flex justify-between items-center group hover:shadow-md hover:border-gray-200 transition-all">
              <div className="space-y-1">
                <p className="font-bold text-lg">{h.item_name}</p>
                <p className="text-xs text-gray-400 font-semibold">
                  取引先: {h.supplier || "不明"} | 納品日: {h.delivery_date}
                </p>
              </div>
              <div className="text-right">
                <span className="font-mono text-xl font-black text-blue-600">
                  +{h.qty}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
