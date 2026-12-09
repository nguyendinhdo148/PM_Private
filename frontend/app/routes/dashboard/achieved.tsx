import React, { useState, useEffect, useRef } from "react";
import { io, Socket } from "socket.io-client";
import { fetchData, postData, updateData, deleteData } from "@/lib/fetch-util";
import { useAuth } from "@/provider/auth-context";
import type { User } from "@/types";
import { usePresence } from "@/provider/presence-context";
import {
  AlertCircle, ArrowLeft, Check, Copy, Crown, FileText, Image as ImageIcon, Loader2, LogOut,
  MessageCircle, MessagesSquare, Paperclip, Pencil, Search, SendHorizontal, Settings,
  SmilePlus, SquarePen, Trash2, UserPlus, UsersRound, X,
} from "lucide-react";

interface Message {
  _id: string;
  sender: User;
  content: string;
  type: string;
  attachments?: Array<{ fileUrl: string; fileType: string; fileName: string; fileSize?: number }>;
  createdAt: string;
  isEdited?: boolean;
  isDeleted?: boolean;
  readBy?: Array<{ user: User; readAt: string }>;
  reactions?: Array<{ emoji: string; user: User | string }>;
}

interface ConversationParticipant {
  user: User;
  joinedAt: string;
  lastReadAt?: string;
}

interface Conversation {
  _id: string;
  type: "direct" | "group" | "workspace" | "project";
  participants: ConversationParticipant[];
  name?: string;
  lastMessageText?: string;
  lastMessage?: { sender?: string | { _id: string } } | string | null;
  /** Người gửi tin cuối (cập nhật realtime ở client) */
  lastSenderId?: string;
  createdAt: string;
  unreadCount?: number;
  createdBy?: string;
}

const getInitials = (name: string) => {
  if (!name) return "U";
  return name.charAt(0).toUpperCase();
};

const getAttachmentUrl = (fileUrl?: string) => {
  if (!fileUrl || /^(https?:|data:|blob:)/i.test(fileUrl)) return fileUrl;
  const cloudName = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME;
  return cloudName
    ? `https://res.cloudinary.com/${cloudName}/image/upload/chat_attachments/${fileUrl}`
    : fileUrl;
};

// Màu avatar ổn định theo tên (cùng 1 người luôn cùng 1 màu)
const AVATAR_GRADIENTS = [
  "from-blue-500 to-indigo-600",
  "from-emerald-500 to-teal-600",
  "from-amber-500 to-orange-600",
  "from-rose-500 to-pink-600",
  "from-violet-500 to-purple-600",
  "from-cyan-500 to-sky-600",
];
const gradientFor = (seed = "") => {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return AVATAR_GRADIENTS[h % AVATAR_GRADIENTS.length];
};

// Component hiển thị Avatar (Ưu tiên ảnh profilePicture, nếu không có thì lấy chữ cái đầu)
const AvatarRender = ({
  user,
  size = "48px",
  group = false,
  name,
  online = false,
}: {
  user?: User;
  size?: string;
  group?: boolean;
  name?: string;
  online?: boolean;
}) => {
  const avatar = renderAvatarCore(user, size, group, name);
  if (!online) return avatar;
  return (
    <span className="relative inline-flex shrink-0">
      {avatar}
      <span
        className="absolute bottom-0 right-0 rounded-full bg-emerald-500 ring-2 ring-white"
        style={{ width: `calc(${size} / 3.6)`, height: `calc(${size} / 3.6)`, minWidth: 8, minHeight: 8 }}
      />
    </span>
  );
};

const renderAvatarCore = (user: User | undefined, size: string, group: boolean, name?: string) => {
  const style = { width: size, height: size, fontSize: `calc(${size} / 2.5)` };
  if (group || !user) {
    return (
      <div
        style={style}
        className={`flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br text-white shadow-sm ${gradientFor(name || "group")}`}
      >
        <UsersRound style={{ width: `calc(${size} / 2.2)`, height: `calc(${size} / 2.2)` }} />
      </div>
    );
  }
  return (
    <div
      style={style}
      className={`flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br font-semibold text-white shadow-sm ring-2 ring-white ${gradientFor(user.name || user._id)}`}
    >
      {user.profilePicture ? (
        <img src={user.profilePicture} alt={user.name} className="h-full w-full object-cover" />
      ) : (
        getInitials(user.name)
      )}
    </div>
  );
};

const sameDay = (a: string, b: string) => new Date(a).toDateString() === new Date(b).toDateString();

const dayLabel = (iso: string) => {
  const d = new Date(iso);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return "Hôm nay";
  if (d.toDateString() === yesterday.toDateString()) return "Hôm qua";
  return d.toLocaleDateString("vi-VN", { weekday: "long", day: "2-digit", month: "2-digit", year: "numeric" });
};

const formatTime = (iso: string) =>
  new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

const REACTIONS = [
  { emoji: "👍", label: "Thích" },
  { emoji: "❤️", label: "Yêu thích" },
  { emoji: "😂", label: "Haha" },
  { emoji: "😮", label: "Wow" },
  { emoji: "😢", label: "Buồn" },
  { emoji: "😡", label: "Phẫn nộ" },
];

// Chữ tự sinh khi chỉ gửi file — không cần lặp lại trong bong bóng (đã có thẻ file)
const AUTO_ATTACHMENT_TEXTS = new Set(["Đã gửi tệp đính kèm", ""]);

const idOf = (v?: string | { _id?: string } | null) => (typeof v === "string" ? v : v?._id || "");

// Ai là người gửi tin cuối của hội thoại
const getLastSenderId = (conv: Conversation) =>
  conv.lastSenderId || (conv.lastMessage && typeof conv.lastMessage === "object" ? idOf(conv.lastMessage.sender) : "");

const Achieved = () => {
  const { user: currentUser } = useAuth();
  
  // State Dữ liệu chính
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [currentConversation, setCurrentConversation] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [allUsers, setAllUsers] = useState<User[]>([]);
  
  // State Trạng thái & UI
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [socketConnected, setSocketConnected] = useState(false);
  const [convSearch, setConvSearch] = useState("");
  const { isOnline, statusText } = usePresence();
  
  // State Tin nhắn
  const [newMessage, setNewMessage] = useState("");
  const [editingMessage, setEditingMessage] = useState<Message | null>(null);
  const [editContent, setEditContent] = useState("");

  // State File & Upload
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  
  // State Modal
  const [showNewChatModal, setShowNewChatModal] = useState(false);
  const [showGroupSettings, setShowGroupSettings] = useState(false);
  const [showAddMemberModal, setShowAddMemberModal] = useState(false);
  const [chatMode, setChatMode] = useState<"direct" | "group">("direct");
  const [groupName, setGroupName] = useState("");
  const [selectedGroupUsers, setSelectedGroupUsers] = useState<User[]>([]);
  
  // Refs
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const socketRef = useRef<Socket | null>(null);
  const currentConversationRef = useRef<Conversation | null>(null);

  useEffect(() => {
    currentConversationRef.current = currentConversation;
  }, [currentConversation]);

  // ==========================================
  // 1. FETCH DỮ LIỆU BAN ĐẦU
  // ==========================================
  const fetchConversations = async () => {
    try {
      setLoading(true);
      const response = await fetchData<Conversation[]>("/chat/conversations");
      setConversations(response);
      setError("");
    } catch (err) {
      console.error("Lỗi lấy danh sách hội thoại:", err);
    } finally {
      setLoading(false);
    }
  };

  const fetchAllUsers = async () => {
    try {
      const response = await fetchData<User[]>("/chat/users");
      setAllUsers(response || []);
    } catch (err) {
      console.error("Lỗi lấy danh sách user:", err);
    }
  };

  const fetchMessages = async (conversationId: string) => {
    try {
      setLoading(true);
      const response = await fetchData<{ messages: Message[] }>(`/chat/conversations/${conversationId}/messages`);
      setMessages(response.messages || []);
    } catch (err) {
      console.error("Lỗi lấy tin nhắn:", err);
    } finally {
      setLoading(false);
    }
  };

  // ==========================================
  // 2. XỬ LÝ UPLOAD FILE & ẢNH (CTRL + C / CHỌN FILE)
  // ==========================================
  const handlePaste = (e: React.ClipboardEvent) => {
    const items = e.clipboardData.items;
    const files: File[] = [];
    for (let i = 0; i < items.length; i++) {
      if (items[i].type.indexOf("image") !== -1 || items[i].type.indexOf("application") !== -1) {
        const file = items[i].getAsFile();
        if (file) files.push(file);
      }
    }
    if (files.length > 0) {
      setSelectedFiles(prev => [...prev, ...files]);
    }
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      // Sao chép file ra một mảng mới trước
      const fileArray = Array.from(files);
      setSelectedFiles((prev) => [...prev, ...fileArray]);
    }
    
    // Dùng setTimeout để đợi React lưu State xong mới reset input
    setTimeout(() => {
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }, 100);
  };

  const removeFile = (index: number) => {
    setSelectedFiles(prev => prev.filter((_, i) => i !== index));
  };

  const uploadFilesToCloudinary = async (): Promise<any[]> => {
    if (selectedFiles.length === 0) return [];
    const uploadedAttachments = [];
    const token = localStorage.getItem("token");
    
    // Đảm bảo URL chính xác
    let baseUrl = import.meta.env.VITE_API_URL || "http://localhost:5001/api-v1";
    if (baseUrl.endsWith('/')) baseUrl = baseUrl.slice(0, -1);
    
    for (const file of selectedFiles) {
      const formData = new FormData();
      formData.append("file", file); 
      
      try {
        // Dùng Fetch native thay vì postData để đảm bảo gửi chuẩn multipart/form-data
        const response = await fetch(`${baseUrl}/chat/upload`, {
          method: "POST",
          headers: {
            "Authorization": `Bearer ${token}` 
          },
          body: formData,
        });

        if (!response.ok) {
          throw new Error(`Upload failed with status ${response.status}`);
        }

        const res = await response.json();
        
        uploadedAttachments.push({
          fileName: file.name,
          fileUrl: res.url || res.secure_url || res.fileUrl, 
          fileType: file.type.startsWith("image/") ? "image" : "file",
          fileSize: file.size,
        });
      } catch (err) {
        console.error("Lỗi upload file:", err);
        setError("Không thể tải lên một số file");
      }
    }
    return uploadedAttachments;
  };

  // ==========================================
  // 3. XỬ LÝ TIN NHẮN (GỬI, SỬA, XOÁ, THẢ TIM)
  // ==========================================
  const sendMessage = async () => {
    if ((!newMessage.trim() && selectedFiles.length === 0) || !currentConversation) return;
    try {
      setUploading(true);
      const attachments = await uploadFilesToCloudinary();
      
      const finalContent = newMessage.trim() 
        ? newMessage.trim() 
        : (attachments.length > 0 ? "Đã gửi tệp đính kèm" : " ");

      const payload = { 
        content: finalContent, 
        type: attachments.length > 0 ? (attachments[0].fileType === "image" ? "image" : "file") : "text",
        attachments: attachments
      };

      const response = await postData<Message>(`/chat/conversations/${currentConversation._id}/messages`, payload);
      
      if (socketRef.current && socketConnected) {
        socketRef.current.emit("send-message", { conversationId: currentConversation._id, messageData: response });
      }
      
      setMessages(prev => [...prev, response]);
      setConversations(prev => {
        const convIndex = prev.findIndex(c => c._id === currentConversation._id);
        if (convIndex === -1) return prev;
        const updatedConv = { 
          ...prev[convIndex], 
          lastMessageText: payload.content || (attachments.length > 0 ? "Đã gửi tệp đính kèm" : ""),
          lastSenderId: currentUser?._id,
        };
        const newConvs = [...prev];
        newConvs.splice(convIndex, 1);
        return [updatedConv, ...newConvs];
      });
      
      setNewMessage("");
      setSelectedFiles([]);
      scrollToBottom();
    } catch (err) {
      console.error("Lỗi gửi tin nhắn:", err);
      setError("Không thể gửi tin nhắn");
    } finally {
      setUploading(false);
    }
  };

  const editMessage = async () => {
    if (!editingMessage || !editContent.trim()) return;
    try {
      await updateData<Message>(`/chat/messages/${editingMessage._id}`, { content: editContent });
      setMessages(prev => prev.map(msg => msg._id === editingMessage._id ? { ...msg, content: editContent, isEdited: true } : msg));
      if (socketRef.current && socketConnected) {
        socketRef.current.emit("edit-message", { messageId: editingMessage._id, content: editContent, conversationId: currentConversation?._id });
      }
      setConversations(prev => prev.map(conv => conv._id === currentConversation?._id ? { ...conv, lastMessageText: editContent } : conv));
      setEditingMessage(null);
      setEditContent("");
    } catch (err) {
      console.error("Lỗi sửa tin nhắn:", err);
    }
  };

  const deleteMessage = async (messageId: string) => {
    try {
      await deleteData(`/chat/messages/${messageId}`);
      setMessages(prev => prev.map(msg => msg._id === messageId ? { ...msg, isDeleted: true, content: "Tin nhắn đã bị thu hồi" } : msg));
      if (socketRef.current && socketConnected) {
        socketRef.current.emit("delete-message", { messageId, conversationId: currentConversation?._id });
      }
    } catch (err) {
      console.error("Lỗi thu hồi tin nhắn:", err);
    }
  };

  const addReaction = async (messageId: string, emoji: string) => {
    try {
      const response = await postData<{ reactions: Array<{ emoji: string; user: User }> }>(`/chat/messages/${messageId}/reactions`, { emoji });
      setMessages(prev => prev.map(msg => msg._id === messageId ? { ...msg, reactions: response.reactions } : msg));
    } catch (err) {
      console.error("Lỗi thả cảm xúc:", err);
    }
  };

  // ==========================================
  // 4. CHỨC NĂNG CRUD HỘI THOẠI & NHÓM
  // ==========================================
  const selectConversation = async (conv: Conversation) => {
    setCurrentConversation(conv);
    if (socketRef.current && socketConnected) {
      socketRef.current.emit("join-conversation", conv._id);
      // Emit mark-read event for real-time updates
      socketRef.current.emit("mark-read", { conversationId: conv._id });
    }
    await fetchMessages(conv._id);
    await postData(`/chat/conversations/${conv._id}/read`, {});
    setConversations(prev => prev.map(c => c._id === conv._id ? { ...c, unreadCount: 0 } : c));
  };

  const createDirectConversation = async (userId: string) => {
    if (!userId) return;
    try {
      const existingConv = conversations.find(conv => {
        if (conv.type === "direct") {
          const otherUser = conv.participants.find(p => p.user._id !== currentUser?._id);
          return otherUser?.user._id === userId;
        }
        return false;
      });
      if (existingConv) {
        await selectConversation(existingConv);
        setShowNewChatModal(false);
        return;
      }
      const response = await fetchData<Conversation>(`/chat/conversations/direct/${userId}`);
      setConversations([response, ...conversations]);
      await selectConversation(response);
      setShowNewChatModal(false);
    } catch (err) {
      setError("Không thể tạo cuộc trò chuyện");
    }
  };

  const createGroupConversation = async () => {
    if (selectedGroupUsers.length === 0) return;
    try {
      const response = await postData<Conversation>("/chat/conversations/group", {
        name: groupName.trim() || "Nhóm trò chuyện",
        participantIds: selectedGroupUsers.map(u => u._id)
      });
      setConversations([response, ...conversations]);
      await selectConversation(response);
      setShowNewChatModal(false);
      setSelectedGroupUsers([]);
      setGroupName("");
    } catch (err) {
      setError("Không thể tạo nhóm chat");
    }
  };

  const addMembersToGroup = async () => {
    if (!currentConversation || selectedGroupUsers.length === 0) return;
    try {
      await postData(`/chat/conversations/${currentConversation._id}/members`, {
        userIds: selectedGroupUsers.map(u => u._id)
      });
      
      const newParticipants = selectedGroupUsers.map(u => ({ user: u, joinedAt: new Date().toISOString() }));
      const updatedConv = { ...currentConversation, participants: [...currentConversation.participants, ...newParticipants] };
      
      setCurrentConversation(updatedConv);
      setConversations(prev => prev.map(c => c._id === updatedConv._id ? updatedConv : c));
      
      setShowAddMemberModal(false);
      setSelectedGroupUsers([]);
    } catch (err) {
      setError("Không thể thêm thành viên");
    }
  };

  const removeMemberFromGroup = async (userId: string) => {
    if (!currentConversation) return;
    if (window.confirm("Bạn có chắc muốn xoá thành viên này khỏi nhóm?")) {
      try {
        await deleteData(`/chat/conversations/${currentConversation._id}/members/${userId}`);
        const updatedConv = { 
          ...currentConversation, 
          participants: currentConversation.participants.filter(p => p.user._id !== userId) 
        };
        setCurrentConversation(updatedConv);
        setConversations(prev => prev.map(c => c._id === updatedConv._id ? updatedConv : c));
      } catch (err) {
        setError("Không thể xoá thành viên");
      }
    }
  };

  const deleteOrLeaveGroup = async () => {
    if (!currentConversation) return;
    if (window.confirm("Bạn có chắc chắn muốn rời/giải tán nhóm này không? Toàn bộ tin nhắn sẽ bị xoá đối với bạn.")) {
      try {
        await deleteData(`/chat/conversations/${currentConversation._id}`);
        setConversations(prev => prev.filter(c => c._id !== currentConversation._id));
        setCurrentConversation(null);
        setShowGroupSettings(false);
      } catch (err) {
        setError("Không thể giải tán nhóm");
      }
    }
  };

  // ==========================================
  // 5. SOCKET & TIỆN ÍCH
  // ==========================================
  useEffect(() => {
    const token = localStorage.getItem("token");
    if (!token || !currentUser) return;
    const socket = io(import.meta.env.VITE_API_URL?.replace("/api-v1", "") || "http://localhost:5001", { auth: { token }, reconnection: true });

    socket.on("connect", () => setSocketConnected(true));
    socket.on("disconnect", () => setSocketConnected(false));

    socket.on("new-message", (data: any) => {
      const message = data.message || data; 
      const convId = data.conversationId || message.conversation || currentConversationRef.current?._id;
      if (convId === currentConversationRef.current?._id) {
        setMessages(prev => {
          if (prev.some(m => m._id === message._id)) return prev;
          return [...prev, message];
        });
        scrollToBottom();
      }
      if (convId) {
        setConversations(prev => {
          const convIndex = prev.findIndex(c => c._id === convId);
          if (convIndex === -1) return prev; 
          const isCurrentConv = convId === currentConversationRef.current?._id;
          const updatedConv = { 
            ...prev[convIndex], 
            lastMessageText: message.content || "Có tin nhắn mới",
            lastSenderId: idOf(message.sender) || prev[convIndex].lastSenderId,
            unreadCount: isCurrentConv ? 0 : (prev[convIndex].unreadCount || 0) + 1
          };
          const newConvs = [...prev];
          newConvs.splice(convIndex, 1);
          return [updatedConv, ...newConvs];
        });
      }
    });

    socket.on("message-edited", (data: any) => {
      const msgId = data.messageId || data._id || (data.message && data.message._id);
      const newContent = data.content || (data.message && data.message.content);
      const convId = data.conversationId || data.conversation || (data.message && data.message.conversation);
      if (!msgId || !newContent) return;
      setMessages(prev => prev.map(msg => msg._id === msgId ? { ...msg, content: newContent, isEdited: true } : msg));
      setConversations(prev => prev.map(conv => (conv._id === convId || conv._id === currentConversationRef.current?._id) ? { ...conv, lastMessageText: newContent } : conv));
    });

    socket.on("message-deleted", (messageId: string) => {
      setMessages(prev => prev.map(msg => msg._id === messageId ? { ...msg, isDeleted: true, content: "Tin nhắn đã bị thu hồi" } : msg));
    });

    socket.on("reaction-added", (data: { messageId: string; reactions: any[]; conversationId?: string; user?: any }) => {
      setMessages(prev => prev.map(msg => msg._id === data.messageId ? { ...msg, reactions: data.reactions } : msg));
    });

    socketRef.current = socket;
    return () => { socket.disconnect(); };
  }, [currentUser]);

  useEffect(() => { scrollToBottom(); }, [messages, selectedFiles]);
  useEffect(() => { fetchConversations(); fetchAllUsers(); }, []);

  const getConversationName = (conv: Conversation): string => {
    if (conv.type === "direct") {
      const otherUser = conv.participants?.find((p) => p.user?._id !== currentUser?._id);
      return otherUser?.user?.name || "Người dùng ẩn";
    }
    return conv.name || "Nhóm";
  };

  const getConversationAvatarUser = (conv: Conversation): User | undefined => {
    if (conv.type === "direct") {
      return conv.participants?.find((p) => p.user?._id !== currentUser?._id)?.user;
    }
    return undefined; // Nhóm dùng icon mặc định
  };

  const scrollToBottom = () => { messagesEndRef.current?.scrollIntoView({ behavior: "smooth" }); };

  const toggleSelectUserForGroup = (user: User) => {
    setSelectedGroupUsers(prev => prev.some(u => u._id === user._id) ? prev.filter(u => u._id !== user._id) : [...prev, user]);
  };

  const filteredUsers = allUsers.filter(user => {
    if (!user) return false;
    // Ẩn người đã có trong nhóm khi đang mở modal Thêm thành viên
    if (showAddMemberModal && currentConversation?.participants.some(p => p.user._id === user._id)) return false;
    const search = searchTerm.toLowerCase();
    return (user.name || "").toLowerCase().includes(search) || (user.email || "").toLowerCase().includes(search);
  });

  if (!currentUser) {
    return (
      <div className="flex h-[60vh] items-center justify-center gap-2 text-sm text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin" /> Đang tải dữ liệu...
      </div>
    );
  }

  const visibleConversations = conversations.filter((conv) =>
    getConversationName(conv).toLowerCase().includes(convSearch.trim().toLowerCase())
  );

  const canSend = (newMessage.trim().length > 0 || selectedFiles.length > 0) && !uploading;

  const iconBtn =
    "flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800";

  const modalInput =
    "h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-400 focus:bg-white focus:ring-4 focus:ring-blue-500/10";

  // Danh sách user dùng chung cho modal tạo chat / thêm thành viên
  const renderUserRow = (user: User, opts: { selectable: boolean; onClick: () => void }) => {
    const isSelected = selectedGroupUsers.some((u) => u._id === user._id);
    return (
      <button
        key={user._id}
        type="button"
        onClick={opts.onClick}
        className={`flex w-full cursor-pointer items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors ${
          opts.selectable && isSelected
            ? "border-blue-200 bg-blue-50"
            : "border-transparent hover:bg-slate-50"
        }`}
      >
        <AvatarRender user={user} online={isOnline(user._id)} size="38px" />
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold text-slate-900">{user.name || "Người dùng ẩn"}</div>
          <div className="truncate text-xs text-slate-500">
            {isOnline(user._id) ? (
              <span className="font-medium text-emerald-600">Đang hoạt động</span>
            ) : (
              statusText(user._id) || user.email || "Không có email"
            )}
          </div>
        </div>
        {opts.selectable ? (
          <span
            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 transition-colors ${
              isSelected ? "border-blue-600 bg-blue-600 text-white" : "border-slate-300"
            }`}
          >
            {isSelected && <Check className="h-3 w-3" strokeWidth={3} />}
          </span>
        ) : (
          <MessageCircle className="h-4 w-4 shrink-0 text-slate-300" />
        )}
      </button>
    );
  };

  return (
    <>
      <div className="mx-auto flex h-[calc(100dvh-6rem)] max-w-[1400px] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm sm:h-[calc(100dvh-7rem)]">
        {/* ========================================================== */}
        {/* SIDEBAR BÊN TRÁI (DANH SÁCH CHAT) */}
        {/* ========================================================== */}
        <aside
          className={`w-full shrink-0 flex-col border-r border-slate-200 bg-white md:flex md:w-[340px] ${
            currentConversation ? "hidden" : "flex"
          }`}
        >
          <div className="space-y-3 px-4 pb-3 pt-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-xl font-bold tracking-tight text-slate-900">Tin nhắn</h2>
                <p className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500">
                  <span className={`h-1.5 w-1.5 rounded-full ${socketConnected ? "bg-emerald-500" : "bg-slate-300"}`} />
                  {socketConnected ? "Đang trực tuyến" : "Đang kết nối..."}
                </p>
              </div>
              <button
                onClick={() => { setChatMode("direct"); setShowNewChatModal(true); }}
                className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-blue-600 text-white shadow-md shadow-blue-600/25 transition hover:scale-105 hover:bg-blue-700 active:scale-95"
                title="Tạo trò chuyện mới"
              >
                <SquarePen className="h-[18px] w-[18px]" />
              </button>
            </div>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                value={convSearch}
                onChange={(e) => setConvSearch(e.target.value)}
                placeholder="Tìm cuộc trò chuyện..."
                className="h-10 w-full rounded-full border border-transparent bg-slate-100 pl-10 pr-4 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-300 focus:bg-white focus:ring-4 focus:ring-blue-500/10"
              />
            </div>
          </div>

          <div className="flex-1 space-y-0.5 overflow-y-auto px-2 pb-3">
            {loading && conversations.length === 0 ? (
              <div className="space-y-2 px-2 pt-2">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="flex items-center gap-3 p-2">
                    <div className="h-12 w-12 animate-pulse rounded-full bg-slate-100" />
                    <div className="flex-1 space-y-2">
                      <div className="h-3 w-1/2 animate-pulse rounded bg-slate-100" />
                      <div className="h-3 w-3/4 animate-pulse rounded bg-slate-100" />
                    </div>
                  </div>
                ))}
              </div>
            ) : conversations.length === 0 ? (
              <div className="flex flex-col items-center px-6 py-12 text-center">
                <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-blue-50 text-blue-600">
                  <MessageCircle className="h-8 w-8" />
                </div>
                <p className="text-sm font-medium text-slate-700">Chưa có tin nhắn nào</p>
                <p className="mt-1 text-xs text-slate-500">Bắt đầu trò chuyện với đồng nghiệp ngay</p>
                <button
                  onClick={() => setShowNewChatModal(true)}
                  className="mt-4 cursor-pointer rounded-full bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-md shadow-blue-600/25 transition hover:bg-blue-700"
                >
                  Bắt đầu trò chuyện
                </button>
              </div>
            ) : visibleConversations.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-slate-400">Không tìm thấy cuộc trò chuyện</p>
            ) : (
              visibleConversations.map((conv) => {
                const isActive = currentConversation?._id === conv._id;
                const isGroup = conv.type !== "direct";
                const unread = conv.unreadCount || 0;
                return (
                  <button
                    key={conv._id}
                    type="button"
                    onClick={() => selectConversation(conv)}
                    className={`relative flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors ${
                      isActive ? "bg-blue-50" : "hover:bg-slate-50"
                    }`}
                  >
                    {isActive && <span className="absolute inset-y-3 left-0 w-1 rounded-r-full bg-blue-600" />}
                    <AvatarRender
                      user={getConversationAvatarUser(conv)}
                      group={isGroup}
                      name={getConversationName(conv)}
                      online={!isGroup && isOnline(getConversationAvatarUser(conv)?._id)}
                      size="48px"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className={`truncate text-[15px] ${isActive || unread ? "font-semibold text-slate-900" : "font-medium text-slate-800"}`}>
                          {getConversationName(conv)}
                        </span>
                        {isGroup && (
                          <span className="shrink-0 rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
                            Nhóm
                          </span>
                        )}
                      </div>
                      <div className={`mt-0.5 truncate text-[13px] ${unread ? "font-semibold text-slate-900" : "text-slate-500"}`}>
                        {conv.lastMessageText && getLastSenderId(conv) === currentUser._id && (
                          <span className="font-medium text-slate-600">Bạn: </span>
                        )}
                        {conv.lastMessageText || "Chưa có tin nhắn"}
                      </div>
                    </div>
                    {unread > 0 && (
                      <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-red-500 px-1.5 text-[11px] font-bold text-white shadow-sm">
                        {unread > 9 ? "9+" : unread}
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* ========================================================== */}
        {/* KHUNG CHAT BÊN PHẢI */}
        {/* ========================================================== */}
        <section
          className={`min-w-0 flex-1 flex-col bg-slate-50 md:flex ${currentConversation ? "flex" : "hidden"}`}
        >
          {currentConversation ? (
            <>
              {/* Header Khung Chat */}
              <div className="flex items-center gap-3 border-b border-slate-200 bg-white/90 px-3 py-3 backdrop-blur sm:px-5">
                <button
                  type="button"
                  onClick={() => setCurrentConversation(null)}
                  className={`${iconBtn} md:hidden`}
                  title="Quay lại"
                >
                  <ArrowLeft className="h-5 w-5" />
                </button>
                <AvatarRender
                  user={getConversationAvatarUser(currentConversation)}
                  group={currentConversation.type !== "direct"}
                  name={getConversationName(currentConversation)}
                  online={currentConversation.type === "direct" && isOnline(getConversationAvatarUser(currentConversation)?._id)}
                  size="42px"
                />
                <div className="min-w-0 flex-1">
                  <h3 className="truncate text-base font-semibold text-slate-900">
                    {getConversationName(currentConversation)}
                  </h3>
                  {currentConversation.type === "direct" ? (
                    (() => {
                      const otherId = getConversationAvatarUser(currentConversation)?._id;
                      const online = isOnline(otherId);
                      return (
                        <p className={`truncate text-xs ${online ? "font-medium text-emerald-600" : "text-slate-500"}`}>
                          {statusText(otherId) || "Trò chuyện trực tiếp"}
                        </p>
                      );
                    })()
                  ) : (
                    <p className="truncate text-xs text-slate-500">
                      {currentConversation.participants.length} thành viên
                      {(() => {
                        const n = currentConversation.participants.filter(
                          (p) => p.user?._id !== currentUser._id && isOnline(p.user?._id)
                        ).length;
                        return n > 0 ? <span className="font-medium text-emerald-600"> · {n} đang hoạt động</span> : null;
                      })()}
                    </p>
                  )}
                </div>
                {currentConversation.type !== "direct" && (
                  <button
                    type="button"
                    onClick={() => setShowGroupSettings(true)}
                    className="flex h-9 cursor-pointer items-center gap-1.5 rounded-full px-3 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
                    title="Quản lý nhóm"
                  >
                    <Settings className="h-4 w-4" />
                    <span className="hidden sm:inline">Quản lý nhóm</span>
                  </button>
                )}
              </div>

              {/* Vùng hiển thị tin nhắn */}
              <div className="flex flex-1 flex-col overflow-y-auto overflow-x-hidden px-3 py-5 sm:px-6 [background-image:radial-gradient(#e2e8f0_1px,transparent_1px)] [background-size:20px_20px]">
                {loading && messages.length === 0 ? (
                  <div className="m-auto flex items-center gap-2 text-sm text-slate-400">
                    <Loader2 className="h-4 w-4 animate-spin" /> Đang tải tin nhắn...
                  </div>
                ) : messages.length === 0 ? (
                  <div className="m-auto flex flex-col items-center text-center">
                    <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-white text-2xl shadow-sm">👋</div>
                    <p className="rounded-full bg-white px-4 py-2 text-sm text-slate-500 shadow-sm">
                      Hãy là người đầu tiên gửi tin nhắn!
                    </p>
                  </div>
                ) : (
                  messages.map((msg, index) => {
                    const isOwn = msg.sender?._id === currentUser._id;
                    const prev = messages[index - 1];
                    const next = messages[index + 1];
                    const newDay = !prev || !sameDay(prev.createdAt, msg.createdAt);
                    const firstOfGroup = newDay || prev?.sender?._id !== msg.sender?._id;
                    const lastOfGroup =
                      !next || next.sender?._id !== msg.sender?._id || !sameDay(next.createdAt, msg.createdAt);
                    const hasReactions = !!msg.reactions?.length && !msg.isDeleted;
                    const hasAttachments = !!msg.attachments?.length && !msg.isDeleted;
                    const myEmojis = new Set(
                      (msg.reactions || []).filter((r) => idOf(r.user) === currentUser._id).map((r) => r.emoji)
                    );
                    const reactionGroups = REACTIONS.map((r) => r.emoji)
                      .concat((msg.reactions || []).map((r) => r.emoji))
                      .filter((e, i, arr) => arr.indexOf(e) === i)
                      .map((emoji) => {
                        const list = (msg.reactions || []).filter((r) => r.emoji === emoji);
                        const names = list.map((r) => {
                          const uid = idOf(r.user);
                          if (uid === currentUser._id) return "Bạn";
                          if (typeof r.user === "object" && r.user?.name) return r.user.name;
                          return currentConversation.participants.find((p) => p.user?._id === uid)?.user?.name || "Ai đó";
                        });
                        return { emoji, count: list.length, mine: myEmojis.has(emoji), names };
                      })
                      .filter((g) => g.count > 0);
                    const showSenderName = !isOwn && firstOfGroup && !msg.isDeleted && currentConversation.type !== "direct";

                    // Bo góc kiểu Messenger: gom các tin liên tiếp của cùng 1 người
                    const bubbleRadius = isOwn
                      ? `rounded-2xl rounded-br-md ${firstOfGroup ? "" : "rounded-tr-md"}`
                      : `rounded-2xl rounded-bl-md ${firstOfGroup ? "" : "rounded-tl-md"}`;

                    {/* Action Menu (Sửa/Xoá/Copy/React) */}
                    const actionMenu = !msg.isDeleted && (
                      <div className="flex items-center gap-0.5 self-center px-1 opacity-0 transition-opacity group-hover/msg:opacity-100">
                        <div className="group/emoji relative">
                          <button className={iconBtn} title="Bày tỏ cảm xúc">
                            <SmilePlus className="h-4 w-4" />
                          </button>
                          <div className={`absolute bottom-full z-30 hidden pb-2 group-hover/emoji:block ${isOwn ? "right-0" : "left-0"}`}>
                            <div className="flex items-center gap-0.5 rounded-full bg-white px-1.5 py-1 shadow-[0_8px_30px_rgba(15,23,42,0.18)] ring-1 ring-slate-900/5 animate-in fade-in zoom-in-90 slide-in-from-bottom-2 duration-200">
                              {REACTIONS.map(({ emoji, label }) => {
                                const mine = myEmojis.has(emoji);
                                return (
                                  <button
                                    key={emoji}
                                    onClick={() => addReaction(msg._id, emoji)}
                                    className={`group/r relative flex h-10 w-10 cursor-pointer items-center justify-center rounded-full text-[26px] leading-none transition-all duration-200 ease-out hover:-translate-y-2 hover:scale-[1.35] active:scale-110 ${
                                      mine ? "bg-blue-50 ring-2 ring-blue-200" : "hover:bg-transparent"
                                    }`}
                                    aria-label={label}
                                  >
                                    <span className="drop-shadow-sm">{emoji}</span>
                                    <span className="pointer-events-none absolute -top-7 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-md bg-slate-900/90 px-1.5 py-0.5 text-[10px] font-medium text-white opacity-0 transition-opacity group-hover/r:opacity-100">
                                      {label}
                                    </span>
                                    {mine && <span className="absolute -bottom-0.5 h-1 w-1 rounded-full bg-blue-500" />}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        </div>
                        <button onClick={() => navigator.clipboard.writeText(msg.content)} className={iconBtn} title="Sao chép">
                          <Copy className="h-4 w-4" />
                        </button>
                        {isOwn && (
                          <>
                            <button onClick={() => { setEditingMessage(msg); setEditContent(msg.content); }} className={iconBtn} title="Sửa">
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button onClick={() => deleteMessage(msg._id)} className={`${iconBtn} hover:bg-red-50 hover:text-red-600`} title="Thu hồi">
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </>
                        )}
                      </div>
                    );

                    return (
                      <React.Fragment key={msg._id}>
                        {newDay && (
                          <div className="my-4 flex items-center justify-center">
                            <span className="rounded-full bg-white/90 px-3 py-1 text-[11px] font-medium capitalize text-slate-500 shadow-sm ring-1 ring-slate-200/70">
                              {dayLabel(msg.createdAt)}
                            </span>
                          </div>
                        )}

                        <div
                          className={`flex items-end gap-2 ${isOwn ? "justify-end" : "justify-start"} ${
                            lastOfGroup ? (hasReactions ? "mb-6" : "mb-3") : hasReactions ? "mb-5" : "mb-0.5"
                          }`}
                        >
                          {!isOwn && (
                            <div className="w-8 shrink-0">
                              {lastOfGroup && <AvatarRender user={msg.sender} online={isOnline(msg.sender?._id)} size="32px" />}
                            </div>
                          )}

                          <div className={`group/msg flex max-w-[85%] items-center sm:max-w-[70%] ${isOwn ? "flex-row-reverse" : "flex-row"}`}>
                            <div className="min-w-0">
                              {showSenderName && (
                                <div className="mb-1 ml-3 text-xs font-medium text-slate-500">{msg.sender?.name}</div>
                              )}
                              <div
                                className={`relative whitespace-pre-wrap break-words px-3.5 py-2 ${bubbleRadius} ${
                                  msg.isDeleted
                                    ? "border border-dashed border-slate-300 bg-transparent text-slate-400"
                                    : isOwn
                                      ? "bg-gradient-to-br from-blue-500 to-blue-600 text-white shadow-sm shadow-blue-600/20"
                                      : "bg-white text-slate-900 shadow-sm ring-1 ring-slate-200/60"
                                }`}
                              >
                                {/* Render File/Ảnh Đính kèm */}
                                {msg.attachments && msg.attachments.length > 0 && !msg.isDeleted && (
                                  <div className={`flex flex-wrap gap-2 ${msg.content && !AUTO_ATTACHMENT_TEXTS.has(msg.content.trim()) ? "mb-2 mt-1" : "mt-1"}`}>
                                    {msg.attachments.map((file, idx) =>
                                      file.fileType === "image" ? (
                                        <img
                                          key={idx}
                                          src={getAttachmentUrl(file.fileUrl)}
                                          alt="attachment"
                                          className="max-h-64 max-w-[240px] cursor-zoom-in rounded-xl object-cover ring-1 ring-black/5 transition hover:opacity-95"
                                          onClick={() => window.open(getAttachmentUrl(file.fileUrl))}
                                        />
                                      ) : (
                                        <a
                                          key={idx}
                                          href={getAttachmentUrl(file.fileUrl)}
                                          target="_blank"
                                          rel="noreferrer"
                                          className={`flex max-w-[260px] items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium no-underline transition ${
                                            isOwn ? "bg-white/15 text-white hover:bg-white/25" : "bg-slate-50 text-blue-700 ring-1 ring-slate-200 hover:bg-slate-100"
                                          }`}
                                        >
                                          <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${isOwn ? "bg-white/20" : "bg-blue-100 text-blue-600"}`}>
                                            <FileText className="h-4 w-4" />
                                          </span>
                                          <span className="truncate">{file.fileName}</span>
                                        </a>
                                      )
                                    )}
                                  </div>
                                )}

                                {/* Render Text */}
                                {msg.content && !(hasAttachments && AUTO_ATTACHMENT_TEXTS.has(msg.content.trim())) && (
                                  <span className={`text-[15px] leading-relaxed ${msg.isDeleted ? "italic" : ""}`}>{msg.content}</span>
                                )}

                                {/* Giờ gửi */}
                                <span
                                  className={`${
                                    hasAttachments && (!msg.content || AUTO_ATTACHMENT_TEXTS.has(msg.content.trim()))
                                      ? "mt-1 flex justify-end"
                                      : "ml-2 inline-flex translate-y-0.5 align-bottom"
                                  } items-center gap-1 whitespace-nowrap text-[10px] ${
                                    msg.isDeleted ? "text-slate-300" : isOwn ? "text-blue-100" : "text-slate-400"
                                  }`}
                                >
                                  {msg.isEdited && !msg.isDeleted && <span>đã sửa ·</span>}
                                  {formatTime(msg.createdAt)}
                                </span>

                                {/* Render Reactions — mỗi cảm xúc 1 chip, bấm để bật/tắt */}
                                {hasReactions && (
                                  <div className={`absolute -bottom-4 z-[5] flex items-center gap-1 ${isOwn ? "right-3" : "left-3"}`}>
                                    {reactionGroups.map((g) => (
                                      <button
                                        key={g.emoji}
                                        onClick={() => addReaction(msg._id, g.emoji)}
                                        title={`${g.names.join(", ")} đã bày tỏ ${g.emoji}`}
                                        className={`flex h-6 cursor-pointer items-center gap-1 rounded-full px-1.5 shadow-sm ring-1 transition-all duration-150 hover:-translate-y-0.5 hover:shadow-md animate-in zoom-in-50 ${
                                          g.mine
                                            ? "bg-blue-50 text-blue-700 ring-blue-300"
                                            : "bg-white text-slate-600 ring-slate-200"
                                        }`}
                                      >
                                        <span className="text-[15px] leading-none">{g.emoji}</span>
                                        {g.count > 1 && <span className="text-[11px] font-semibold tabular-nums">{g.count}</span>}
                                      </button>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </div>
                            {actionMenu}
                          </div>
                        </div>
                      </React.Fragment>
                    );
                  })
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Thanh nhập liệu (Nhập Text, Đính kèm File, Gửi) */}
              <div className="border-t border-slate-200 bg-white px-3 py-3 sm:px-5">
                {/* Vùng xem trước file chuẩn bị gửi */}
                {selectedFiles.length > 0 && (
                  <div className="mb-3 flex gap-2.5 overflow-x-auto pb-1">
                    {selectedFiles.map((file, idx) => (
                      <div
                        key={idx}
                        className="group/file relative flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-slate-100 ring-1 ring-slate-200"
                      >
                        {file.type.startsWith("image/") ? (
                          <img src={URL.createObjectURL(file)} alt="preview" className="h-full w-full object-cover" />
                        ) : (
                          <div className="flex flex-col items-center gap-0.5 px-1 text-slate-500">
                            <FileText className="h-5 w-5" />
                            <span className="w-full truncate text-[9px]">{file.name}</span>
                          </div>
                        )}
                        <button
                          onClick={() => removeFile(idx)}
                          className="absolute right-1 top-1 flex h-5 w-5 cursor-pointer items-center justify-center rounded-full bg-slate-900/70 text-white transition hover:bg-slate-900"
                          title="Bỏ file"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex items-center gap-2">
                  <input type="file" multiple ref={fileInputRef} onChange={handleFileSelect} className="hidden" accept="image/*,.pdf,.doc,.docx,.xls,.xlsx" />

                  <button
                    onClick={() => fileInputRef.current?.click()}
                    className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-blue-50 hover:text-blue-600"
                    title="Đính kèm file/ảnh"
                  >
                    <Paperclip className="h-5 w-5" />
                  </button>
                  <button
                    onClick={() => fileInputRef.current?.click()}
                    className="hidden h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-blue-50 hover:text-blue-600 sm:flex"
                    title="Gửi ảnh"
                  >
                    <ImageIcon className="h-5 w-5" />
                  </button>

                  <input
                    type="text"
                    value={newMessage}
                    onChange={(e) => setNewMessage(e.target.value)}
                    onKeyPress={(e) => e.key === "Enter" && sendMessage()}
                    onPaste={handlePaste}
                    placeholder="Nhập tin nhắn hoặc dán ảnh (Ctrl+V)..."
                    className="h-11 min-w-0 flex-1 rounded-full border border-transparent bg-slate-100 px-5 text-[15px] text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-300 focus:bg-white focus:ring-4 focus:ring-blue-500/10 disabled:opacity-60"
                    disabled={uploading}
                  />

                  <button
                    onClick={sendMessage}
                    disabled={!canSend}
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-all ${
                      canSend
                        ? "cursor-pointer bg-blue-600 text-white shadow-md shadow-blue-600/30 hover:scale-105 hover:bg-blue-700 active:scale-95"
                        : "cursor-default bg-slate-100 text-slate-400"
                    }`}
                    title="Gửi"
                  >
                    {uploading ? <Loader2 className="h-5 w-5 animate-spin" /> : <SendHorizontal className="h-5 w-5" />}
                  </button>
                </div>
              </div>
            </>
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-4 px-6 text-center">
              <div className="relative">
                <div className="absolute inset-0 animate-pulse rounded-3xl bg-blue-200/50 blur-2xl" />
                <div className="relative flex h-24 w-24 items-center justify-center rounded-3xl bg-gradient-to-br from-blue-500 to-indigo-600 text-white shadow-xl shadow-blue-600/30">
                  <MessagesSquare className="h-11 w-11" />
                </div>
              </div>
              <div>
                <p className="text-lg font-semibold text-slate-900">Chào mừng đến Messenger</p>
                <p className="mt-1 text-sm text-slate-500">Chọn một hội thoại bên trái hoặc tạo cuộc trò chuyện mới</p>
              </div>
              <button
                onClick={() => { setChatMode("direct"); setShowNewChatModal(true); }}
                className="flex cursor-pointer items-center gap-2 rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-blue-700 shadow-sm ring-1 ring-slate-200 transition hover:bg-blue-50"
              >
                <SquarePen className="h-4 w-4" /> Tin nhắn mới
              </button>
            </div>
          )}
        </section>
      </div>

      {/* ========================================================== */}
      {/* MODAL 1: TẠO CHAT / NHÓM MỚI */}
      {/* ========================================================== */}
      {showNewChatModal && (
        <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm" onClick={() => setShowNewChatModal(false)}>
          <div className="flex max-h-[85vh] w-full max-w-[460px] flex-col overflow-hidden rounded-2xl bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-6 pb-2 pt-5">
              <h3 className="text-lg font-semibold text-slate-900">Cuộc trò chuyện mới</h3>
              <button onClick={() => setShowNewChatModal(false)} className={iconBtn} title="Đóng">
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* TABS LỰA CHỌN */}
            <div className="px-6 pt-2">
              <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
                {([
                  { mode: "direct", label: "Chat 1-1", icon: MessageCircle },
                  { mode: "group", label: "Tạo nhóm", icon: UsersRound },
                ] as const).map(({ mode, label, icon: Icon }) => (
                  <button
                    key={mode}
                    onClick={() => setChatMode(mode)}
                    className={`flex cursor-pointer items-center justify-center gap-2 rounded-lg py-2 text-sm font-semibold transition-all ${
                      chatMode === mode ? "bg-white text-blue-700 shadow-sm" : "text-slate-500 hover:text-slate-800"
                    }`}
                  >
                    <Icon className="h-4 w-4" /> {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-1 flex-col gap-3 overflow-y-auto px-6 py-4">
              {chatMode === "group" && (
                <input type="text" placeholder="Tên nhóm (tuỳ chọn)" value={groupName} onChange={(e) => setGroupName(e.target.value)} className={modalInput} />
              )}

              <div className="relative">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input type="text" placeholder="Tìm theo tên hoặc email..." value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} className={`${modalInput} pl-10`} />
              </div>

              {chatMode === "group" && selectedGroupUsers.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {selectedGroupUsers.map((u) => (
                    <span key={u._id} className="flex items-center gap-1.5 rounded-full bg-blue-50 py-1 pl-1 pr-2 text-xs font-medium text-blue-700 ring-1 ring-blue-100">
                      <AvatarRender user={u} size="20px" />
                      {u.name}
                      <button onClick={() => toggleSelectUserForGroup(u)} className="cursor-pointer rounded-full p-0.5 hover:bg-blue-100">
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              <div className="-mx-2 min-h-[200px] max-h-[300px] space-y-0.5 overflow-y-auto">
                {filteredUsers.length === 0 ? (
                  <p className="py-8 text-center text-sm text-slate-400">Không tìm thấy người dùng</p>
                ) : (
                  filteredUsers.map((user) =>
                    renderUserRow(user, {
                      selectable: chatMode === "group",
                      onClick: () => (chatMode === "direct" ? createDirectConversation(user._id) : toggleSelectUserForGroup(user)),
                    })
                  )
                )}
              </div>
            </div>

            {chatMode === "group" && (
              <div className="border-t border-slate-100 px-6 py-4">
                <button
                  onClick={createGroupConversation}
                  disabled={selectedGroupUsers.length === 0}
                  className="h-11 w-full cursor-pointer rounded-xl bg-blue-600 text-sm font-semibold text-white shadow-md shadow-blue-600/25 transition hover:bg-blue-700 disabled:cursor-default disabled:bg-slate-200 disabled:text-slate-400 disabled:shadow-none"
                >
                  Tạo nhóm ({selectedGroupUsers.length})
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================================== */}
      {/* MODAL 2: QUẢN LÝ NHÓM (CRUD MEMBERS) */}
      {/* ========================================================== */}
      {showGroupSettings && currentConversation && (
        <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm" onClick={() => setShowGroupSettings(false)}>
          <div className="flex max-h-[80vh] w-full max-w-[420px] flex-col overflow-hidden rounded-2xl bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="relative flex flex-col items-center border-b border-slate-100 px-6 pb-5 pt-6 text-center">
              <button onClick={() => setShowGroupSettings(false)} className={`${iconBtn} absolute right-4 top-4`} title="Đóng">
                <X className="h-5 w-5" />
              </button>
              <AvatarRender group name={getConversationName(currentConversation)} size="64px" />
              <h3 className="mt-3 text-lg font-semibold text-slate-900">{getConversationName(currentConversation)}</h3>
              <p className="text-xs text-slate-500">{currentConversation.participants.length} thành viên</p>
            </div>

            <div className="flex-1 overflow-y-auto px-4 py-4">
              <div className="mb-2 flex items-center justify-between px-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Thành viên</span>
                <button
                  onClick={() => { setShowGroupSettings(false); setShowAddMemberModal(true); }}
                  className="flex cursor-pointer items-center gap-1 rounded-full bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 transition hover:bg-blue-100"
                >
                  <UserPlus className="h-3.5 w-3.5" /> Thêm
                </button>
              </div>

              <div className="space-y-0.5">
                {currentConversation.participants.map((p) => (
                  <div key={p.user._id} className="group/member flex items-center gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-slate-50">
                    <AvatarRender user={p.user} online={isOnline(p.user._id)} size="38px" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 truncate text-sm font-semibold text-slate-900">
                        {p.user.name}
                        {p.user._id === currentUser._id && <span className="font-normal text-slate-500">(Bạn)</span>}
                        {p.user._id === currentConversation.createdBy && (
                          <span className="flex items-center gap-0.5 rounded-full bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 ring-1 ring-amber-200">
                            <Crown className="h-3 w-3" /> Trưởng nhóm
                          </span>
                        )}
                      </div>
                      <div className="truncate text-xs text-slate-500">
                        {p.user._id === currentUser._id ? (
                          p.user.email
                        ) : isOnline(p.user._id) ? (
                          <span className="font-medium text-emerald-600">Đang hoạt động</span>
                        ) : (
                          statusText(p.user._id) || p.user.email
                        )}
                      </div>
                    </div>
                    {p.user._id !== currentUser._id && (
                      <button
                        onClick={() => removeMemberFromGroup(p.user._id)}
                        className="cursor-pointer rounded-lg px-2.5 py-1.5 text-xs font-semibold text-red-600 opacity-70 transition hover:bg-red-50 hover:opacity-100"
                      >
                        Xoá
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="flex gap-2 border-t border-slate-100 px-6 py-4">
              <button
                onClick={() => setShowGroupSettings(false)}
                className="h-11 flex-1 cursor-pointer rounded-xl bg-slate-100 text-sm font-semibold text-slate-700 transition hover:bg-slate-200"
              >
                Đóng
              </button>
              <button
                onClick={deleteOrLeaveGroup}
                className="flex h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-red-50 text-sm font-semibold text-red-600 ring-1 ring-red-200 transition hover:bg-red-100"
              >
                <LogOut className="h-4 w-4" /> Rời / Giải tán
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2.1: THÊM MEMBER VÀO NHÓM */}
      {showAddMemberModal && (
        <div className="fixed inset-0 z-[1100] flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm" onClick={() => setShowAddMemberModal(false)}>
          <div className="w-full max-w-[420px] rounded-2xl bg-white p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <h3 className="mb-4 text-lg font-semibold text-slate-900">Thêm thành viên</h3>
            <div className="relative mb-3">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input type="text" placeholder="Tìm kiếm người dùng..." value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} className={`${modalInput} pl-10`} />
            </div>

            <div className="-mx-2 mb-4 max-h-[260px] space-y-0.5 overflow-y-auto">
              {filteredUsers.length === 0 ? (
                <p className="py-8 text-center text-sm text-slate-400">Không có người dùng phù hợp</p>
              ) : (
                filteredUsers.map((user) => renderUserRow(user, { selectable: true, onClick: () => toggleSelectUserForGroup(user) }))
              )}
            </div>

            <div className="flex gap-2">
              <button onClick={() => setShowAddMemberModal(false)} className="h-11 flex-1 cursor-pointer rounded-xl bg-slate-100 text-sm font-semibold text-slate-700 transition hover:bg-slate-200">
                Hủy
              </button>
              <button
                onClick={addMembersToGroup}
                disabled={selectedGroupUsers.length === 0}
                className="h-11 flex-1 cursor-pointer rounded-xl bg-blue-600 text-sm font-semibold text-white shadow-md shadow-blue-600/25 transition hover:bg-blue-700 disabled:cursor-default disabled:bg-slate-200 disabled:text-slate-400 disabled:shadow-none"
              >
                Thêm ({selectedGroupUsers.length})
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================== */}
      {/* MODAL 3: SỬA TIN NHẮN */}
      {/* ========================================================== */}
      {editingMessage && (
        <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-[460px] rounded-2xl bg-white p-6 shadow-2xl">
            <h3 className="mb-4 flex items-center gap-2 text-lg font-semibold text-slate-900">
              <Pencil className="h-4 w-4 text-blue-600" /> Sửa tin nhắn
            </h3>
            <textarea
              value={editContent}
              onChange={(e) => setEditContent(e.target.value)}
              autoFocus
              className="mb-5 min-h-[110px] w-full resize-none rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-900 outline-none transition focus:border-blue-400 focus:bg-white focus:ring-4 focus:ring-blue-500/10"
            />
            <div className="flex justify-end gap-2">
              <button onClick={() => setEditingMessage(null)} className="h-10 cursor-pointer rounded-xl px-4 text-sm font-semibold text-slate-600 transition hover:bg-slate-100">
                Hủy
              </button>
              <button onClick={editMessage} className="h-10 cursor-pointer rounded-xl bg-blue-600 px-5 text-sm font-semibold text-white shadow-md shadow-blue-600/25 transition hover:bg-blue-700">
                Lưu
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ERROR TOAST */}
      {error && (
        <div className="fixed bottom-6 left-1/2 z-[2000] flex -translate-x-1/2 items-center gap-2 rounded-full bg-red-600 px-5 py-3 text-sm font-medium text-white shadow-lg shadow-red-600/30">
          <AlertCircle className="h-4 w-4" />
          {error}
          <button onClick={() => setError("")} className="ml-1 cursor-pointer rounded-full p-0.5 hover:bg-white/20" title="Đóng">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </>
  );
};

export default Achieved;