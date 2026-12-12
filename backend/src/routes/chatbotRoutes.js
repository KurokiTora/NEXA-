import { Router } from 'express';
import { authenticate } from '../middleware/authenticate.js';
import { generateChatbotReply } from '../services/chatbotService.js';
import { buildLecturerChatContext } from '../services/chatbotLecturerService.js';
import { buildStudentChatContext } from '../services/chatbotStudentService.js';

const router = Router();

const MAX_HISTORY_TURNS = 10;

// Keep only well-formed earlier turns so clients cannot inject system prompts.
function cleanHistory(raw) {
    if (!Array.isArray(raw)) return [];

    return raw
        .filter(
            item =>
                item &&
                (item.role === 'user' || item.role === 'assistant') &&
                typeof item.content === 'string' &&
                item.content.trim()
        )
        .slice(-MAX_HISTORY_TURNS)
        .map(item => ({
            role: item.role,
            content: item.content.trim().slice(0, 2000)
        }));
}

// POST /api/chatbot/message
router.post('/message', authenticate, async (req, res) => {
    try {
        // Ambil pesan dari request body
        const message = req.body?.message;

        // Validasi tipe dan isi pesan
        if (typeof message !== 'string' || !message.trim()) {
            return res.status(400).json({
                success: false,
                message: 'Pesan tidak boleh kosong.',
                data: null
            });
        }

        // Bersihkan spasi di awal dan akhir pesan
        const cleanMessage = message.trim();

        // Validasi panjang pesan setelah dibersihkan
        if (cleanMessage.length > 2000) {
            return res.status(400).json({
                success: false,
                message: 'Pesan maksimal 2000 karakter.',
                data: null
            });
        }

        // Dosen: sertakan data kelasnya (nilai, kehadiran, tugas) dari database.
        // Mahasiswa: sertakan data akademiknya sendiri (nilai, kehadiran, jadwal).
        // Jika gagal diambil, chatbot tetap menjawab tanpa data tersebut.
        let context = null;

        try {
            if (req.user.role === 'lecturer') {
                context = await buildLecturerChatContext(req.user.id);
            } else if (req.user.role === 'student') {
                context = await buildStudentChatContext(req.user.id);
            }
        } catch (error) {
            console.error('Chatbot context error:', error.message);
        }

        // Kirim pesan ke Groq melalui chatbot service
        const reply = await generateChatbotReply(
            cleanMessage,
            cleanHistory(req.body?.history),
            context
        );

        return res.status(200).json({
            success: true,
            message: 'Chatbot berhasil memberikan respons.',
            data: {
                role: 'assistant',
                reply
            }
        });

    } catch (error) {
        console.error('Chatbot error:', error.message);

        return res.status(500).json({
            success: false,
            message: 'NEXA AI sedang mengalami kendala.',
            data: null
        });
    }
});

export default router;