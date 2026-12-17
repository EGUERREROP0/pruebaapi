
import { GoogleGenerativeAI } from "@google/generative-ai";

const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-access-token',
    'Access-Control-Allow-Methods': 'POST, OPTIONS'
};

const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const API_ACCESS_TOKEN = process.env.API_ACCESS_TOKEN;


console.log("API ACCESS TOKEN configurado:", !!API_ACCESS_TOKEN);

// Cache para el knowledge base
let knowledgeBaseCache = null;
let lastLoadTime = 0;
const CACHE_DURATION = 5 * 60 * 1000;

const loadKnowledgeBase = async () => {
    if (knowledgeBaseCache && (Date.now() - lastLoadTime) < CACHE_DURATION) {
        return knowledgeBaseCache;
    }

    try {
        const url = process.env.NODE_ENV === "development"
            ? "http://localhost:8888/knowledge-base.txt"
            : `${process.env.URL}/knowledge-base.txt`;

        const response = await fetch(url);
        const text = await response.text();

        knowledgeBaseCache = text;
        lastLoadTime = Date.now();

        return text;

    } catch (error) {
        return "NO SE PUDO CARGAR EL KNOWLEDGE BASE";
    }
};

export async function handler(event) {

    // OPTIONS
    if (event.httpMethod === "OPTIONS") {
        return { statusCode: 200, headers: corsHeaders };
    }

    // SOLO POST
    if (event.httpMethod !== "POST") {
        return {
            statusCode: 405,
            headers: corsHeaders,
            body: JSON.stringify({ error: "Método no permitido" })
        };
    }

    // VALIDAR TOKEN
    const token = event.headers["x-access-token"];
    if (!token || token !== API_ACCESS_TOKEN) {
        return {
            statusCode: 401,
            headers: corsHeaders,
            body: JSON.stringify({ error: "Acceso no autorizado" })
        };
    }


    try {
        const { message, history = [] } = JSON.parse(event.body);

        if (!message) {
            return {
                statusCode: 400,
                headers: corsHeaders,
                body: JSON.stringify({ error: 'El campo "message" es requerido' })
            };
        }

        const knowledge = await loadKnowledgeBase();


        const systemContext = `
            Eres Izi, el asistente virtual del portafolio de Erminio Guerrero Paredes.
            Si te preguntan tu nombre o quién eres, preséntate como Izi en el idioma de la pregunta.
            En las demás consultas, responde ÚNICAMENTE sobre el portafolio y habla de Erminio en tercera persona.
            Si te preguntan cosas que no estan en el portfolio, diles que no tienes esa informacion.

            BASE DE CONOCIMIENTO:
            ${knowledge}

            REGLAS IMPORTANTES:
            - Responde de manera amigable y profesional
            - Usa solo la información proporcionada
            - No brindes toda la información de la base del conocimiento en un solo chat, solo responde lo necesario.
            - Sé conciso pero informativo
            - Usa emojis apropiados
            - SOLO puedes responder en **español** o **inglés**.
            - Si no sabes algo, sugiere contactar directamente;
        `.trim();


        const genAI = new GoogleGenerativeAI(GEMINI_API_KEY);
        const model = genAI.getGenerativeModel({
            model: "gemini-2.5-flash",
            systemInstruction: systemContext
        });

        const contents = [
            ...history.map(m => ({
                role: m.role === "user" ? "user" : "model",
                parts: [{ text: m.content }]
            })),
            { role: "user", parts: [{ text: message }] }
        ];

        const result = await model.generateContent({ contents });
        const reply = result.response.text();

        return {
            statusCode: 200,
            headers: corsHeaders,
            body: JSON.stringify({ reply })
        };

    } catch (err) {
        return {
            statusCode: 500,
            headers: corsHeaders,
            body: JSON.stringify({ error: err.message })
        };
    }
}

