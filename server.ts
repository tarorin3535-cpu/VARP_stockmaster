import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import dotenv from "dotenv";
import { GoogleGenAI, Type } from "@google/genai";

dotenv.config();

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    }
  }
});

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: '10mb' })); // Allow larger base64 image transfers from cameras

  // API 1: Health check
  app.get("/api/health", (req, res) => {
    res.json({ status: "ok" });
  });

  // API 3: Gemini Smart OCR (Receipt/Invoice parsing to structured JSON)
  app.post("/api/ocr-scan", async (req, res) => {
    const { imageBase64, mimeType } = req.body;
    if (!imageBase64) {
      return res.status(400).json({ error: "imageBase64 is required" });
    }

    try {
      const parsedMime = mimeType || "image/jpeg";
      const base64Clean = imageBase64.replace(/^data:image\/\w+;base64,/, "");

      const imagePart = {
        inlineData: {
          mimeType: parsedMime,
          data: base64Clean,
        },
      };

      const todayStr = new Date().toISOString().split('T')[0];

      const promptPart = {
        text: `仕入れ伝票、納品書、領収書、レシートなどの食材仕入れ画像から、仕入れた商品のリストを高度に解析・抽出してください。
日本語の表記（漢字・ひらがな・カタカナ、英語混在など）を正確に読み取り、表データや項目一覧から「品名」「数量」「価格」「単位」「仕入れ業者名」「納品日」を抽出してください。
数量が読み取れない場合はデフォルトで「1」をセットしてください。納品日が伝票に記載されている場合はその日付（YYYY-MM-DD 形式）にし、無ければ今日の現在日付「${todayStr}」をセットしてください。
仕入れ業者名についても「supplier」として可能な限り探してセットしてください。

必ず指定されたJSON形式に沿って出力してください。`,
      };

      const response = await ai.models.generateContent({
        model: "gemini-3.5-flash",
        contents: { parts: [imagePart, promptPart] },
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              items: {
                type: Type.ARRAY,
                description: "分析された仕入れ商品・食材の一覧",
                items: {
                  type: Type.OBJECT,
                  properties: {
                    item_name: {
                      type: Type.STRING,
                      description: "仕入れた食材名や商品名（単なる記号や枝番は除き、一般的な日本語食材名に整形。例：'美明豚バラ'、'たまねぎ'など）"
                    },
                    qty: {
                      type: Type.NUMBER,
                      description: "仕入れた正の数量数値（例: 2.5, 5, 12 など）"
                    },
                    unit: {
                      type: Type.STRING,
                      description: "仕入れ数量の単位（kg, g, L, ml, 個, 本, 枚, 箱, パック, 缶, 袋など適切なもの。無ければ'個'）"
                    },
                    price: {
                      type: Type.NUMBER,
                      description: "その食材アイテムの仕入れ金額、または単価（円）。不明なら0"
                    },
                    supplier: {
                      type: Type.STRING,
                      description: "伝票に記載されている仕入れ先や業者名、ベンダー名。不明なら'不明ベンダー'"
                    },
                    delivery_date: {
                      type: Type.STRING,
                      description: "伝票に記載されている伝票日付、または納品日。YYYY-MM-DD形式。無ければ今日の現在日時"
                    }
                  },
                  required: ["item_name", "qty", "unit"]
                }
              }
            },
            required: ["items"]
          }
        }
      });

      const responseText = response.text || "{}";
      const parsedData = JSON.parse(responseText.trim());
      return res.json(parsedData);
    } catch (e: any) {
      console.error("Gemini OCR Scan API Error:", e);
      return res.status(500).json({ error: "Failed to parse receipt/invoice via Gemini", details: e.message });
    }
  });

  // API 2: Send LINE notification
  app.post("/api/send-line", async (req, res) => {
    const { storeName, lowStockItems } = req.body;
    
    if (!storeName || !lowStockItems || !Array.isArray(lowStockItems) || lowStockItems.length === 0) {
      return res.status(400).json({ error: "Invalid payload: storeName and lowStockItems are required." });
    }

    const token = process.env.LINE_CHANNEL_ACCESS_TOKEN;
    const userId = process.env.LINE_USER_ID;

    if (!token || !userId) {
      console.warn("LINE_CHANNEL_ACCESS_TOKEN or LINE_USER_ID is not configured in .env");
      return res.status(400).json({ 
        error: "LINE_CREDENTIALS_MISSING", 
        message: "LINE credentials (Access Token or User ID) are not configured." 
      });
    }

    // Construct highly legible Japanese message text for fallback/staff sharing
    let messageText = `【${storeName}】発注アラート\n`;
    messageText += `⚠️ 以下の食材が最小目途（在庫下限）を下回っています。速やかに発注してください。\n\n`;

    const itemRows: any[] = [];
    let emailBody = `いつもお世話になっております。\n`;
    emailBody += `【${storeName}】発注担当者です。\n\n`;
    emailBody += `以下の食材につきまして、基準値を下回ったため発注手配のご確認をお願いいたします。\n\n`;
    emailBody += `【不足食材一覧】\n`;

    let shareText = `【スタッフ共有：在庫不足アラート】\n`;
    shareText += `現在、${storeName}にて以下の食材が下限値を下回っています。調理時の使用量に気を付けつつ、追加仕入れ・検入手配のサポートをお願いいたします。\n\n`;

    lowStockItems.forEach((item: any) => {
      const minVal = item.min;
      const currentVal = item.stock;
      const missing = Math.max(0, parseFloat((minVal - currentVal).toFixed(2)));
      
      messageText += `・${item.name}\n  [現在] ${currentVal}${item.unit} / [目途] ${minVal}${item.unit}\n  [不足] ${missing}${item.unit}\n\n`;
      emailBody += `・${item.name}：不足数量 ${missing}${item.unit} (現在の在庫: ${currentVal}${item.unit} / 基準目途: ${minVal}${item.unit})\n`;
      shareText += `⚠️ ${item.name} (在庫: ${currentVal}${item.unit} / 不足: ${missing}${item.unit})\n`;

      itemRows.push({
        "type": "box",
        "layout": "vertical",
        "margin": "md",
        "contents": [
          {
            "type": "box",
            "layout": "horizontal",
            "contents": [
              {
                "type": "text",
                "text": item.name,
                "weight": "bold",
                "size": "sm",
                "color": "#111827",
                "wrap": true,
                "flex": 5
              },
              {
                "type": "text",
                "text": `不足: ${missing}${item.unit}`,
                "weight": "bold",
                "size": "sm",
                "color": "#EF4444",
                "align": "end",
                "flex": 3
              }
            ]
          },
          {
            "type": "text",
            "text": `現在: ${currentVal}${item.unit} / 基準: ${minVal}${item.unit}`,
            "size": "xs",
            "color": "#6B7280",
            "margin": "xs"
          }
        ]
      });
    });

    const appUrl = process.env.APP_URL || "https://ai.studio/build";
    messageText += `▼ STOCKMASTERで在庫を確認する\n${appUrl}`;
    
    let orderDetailsText = "";
    lowStockItems.forEach((item: any) => {
      const minVal = item.min;
      const currentVal = item.stock;
      const missing = Math.max(0, parseFloat((minVal - currentVal).toFixed(2)));
      orderDetailsText += `・品名：${item.name} / 数量：${missing}${item.unit}\n`;
    });

    const shortEmailBody = `お取引先様

いつも大変お世話になっております。
${storeName} の発注担当でございます。

下記のとおり発注いたしますので、ご手配のほど何卒よろしくお願い申し上げます。

記

【発注内容】
${orderDetailsText}
【希望納期】
・最短での納品を希望いたします。

以上

何卒よろしくお願い申し上げます。`;
    const shortShareText = `【スタッフ共有：低在庫アラート】\n${storeName}で一部食材が在庫基準を下回りました。共有の上、対応をお願いします。\n\n▼ STOCKMASTER\n${appUrl}?tab=order`;

    const mailtoUrl = `mailto:?subject=${encodeURIComponent(`【発注依頼】${storeName}より：食材発注のご連絡`)}&body=${encodeURIComponent(shortEmailBody)}`;
    const shareUrl = `https://line.me/R/share?text=${encodeURIComponent(shortShareText)}`;

    // LINE restricts URI action length to 1000 characters.
    // If the encoded mailtoUrl exceeds this, we fall back to a streamlined version, and then to a web-app redirection.
    let mailButtonLabel = "📧 発注メールの下書き作成";
    let mailButtonUri = mailtoUrl;

    if (mailButtonUri.length > 950) {
      // 1st Fallback: Compact item presentation (without extra lines and spaces)
      let compactDetails = "";
      lowStockItems.forEach((item: any) => {
        const minVal = item.min;
        const currentVal = item.stock;
        const missing = Math.max(0, parseFloat((minVal - currentVal).toFixed(2)));
        compactDetails += `${item.name}:${missing}${item.unit}/`;
      });
      if (compactDetails.endsWith("/")) {
        compactDetails = compactDetails.slice(0, -1);
      }

      const backupEmailBody = `お取引先様\n\nいつもお世話になっております。${storeName}の発注担当です。下記を発注します。\n\n【発注内容】\n${compactDetails}\n\n希望納期：最短\n\n以上、何卒よろしくお願い申し上げます。`;
      mailButtonUri = `mailto:?subject=${encodeURIComponent(`【発注依頼】${storeName}より：食材発注`)}&body=${encodeURIComponent(backupEmailBody)}`;
    }

    if (mailButtonUri.length > 950) {
      // 2nd Fallback: Directly redirect to the application's order tab where they can trigger mailto safely
      mailButtonLabel = "📋 アプリで発注メールを生成";
      mailButtonUri = `${appUrl}?tab=order`;
    }

    const flexBubble = {
      "type": "bubble",
      "header": {
        "type": "box",
        "layout": "vertical",
        "backgroundColor": "#1E293B",
        "contents": [
          {
            "type": "text",
            "text": "STOCKMASTER",
            "color": "#10B981",
            "weight": "bold",
            "size": "xs"
          },
          {
            "type": "text",
            "text": "⚠️ 発注アラート (低在庫)",
            "color": "#FFFFFF",
            "weight": "bold",
            "size": "md",
            "margin": "xs",
            "wrap": true
          }
        ],
        "paddingAll": "lg"
      },
      "body": {
        "type": "box",
        "layout": "vertical",
        "contents": [
          {
            "type": "text",
            "text": `対象店舗: ${storeName}`,
            "weight": "bold",
            "size": "xs",
            "color": "#4B5563"
          },
          {
            "type": "separator",
            "margin": "md"
          },
          ...itemRows
        ]
      },
      "footer": {
        "type": "box",
        "layout": "vertical",
        "spacing": "sm",
        "contents": [
          {
            "type": "button",
            "action": {
              "type": "uri",
              "label": "📲 アプリで在庫を確認",
              "uri": `${appUrl}?tab=order`
            },
            "style": "primary",
            "color": "#2563EB",
            "height": "sm"
          },
          {
            "type": "button",
            "action": {
              "type": "uri",
              "label": mailButtonLabel,
              "uri": mailButtonUri
            },
            "style": "secondary",
            "height": "sm"
          },
          {
            "type": "button",
            "action": {
              "type": "uri",
              "label": "💬 LINEでスタッフ共有",
              "uri": shareUrl
            },
            "style": "link",
            "height": "sm"
          }
        ],
        "paddingAll": "md"
      }
    };

    try {
      const response = await fetch("https://api.line.me/v2/bot/message/push", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({
          to: userId,
          messages: [
            {
              "type": "flex",
              "altText": `【${storeName}】不足食材アラート`,
              "contents": flexBubble
            },
            {
              "type": "text",
              "text": messageText.trim()
            }
          ]
        })
      });

      if (!response.ok) {
        const errorText = await response.text();
        console.error(`LINE API request failed with status ${response.status}:`, errorText);
        return res.status(502).json({ error: "LINE API communication failure", details: errorText });
      }

      const responseData = await response.json().catch(() => ({}));
      return res.json({ success: true, details: responseData });
    } catch (error: any) {
      console.error("Error connecting to LINE Messaging API:", error);
      return res.status(500).json({ error: "Internal server error connecting to LINE API", details: error.message });
    }
  });

  // Vite middleware for development vs static asset serving in production
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = __dirname;
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on port ${PORT}`);
  });
}

startServer();
