
// --- SUPABASE CONFIG ---
const SUPABASE_CONFIG = {
    url: "https://gyrevspaguobswkqcwib.supabase.co", 
    anonKey: "sb_publishable_VIxq5GnsFr5F8ApPTRrDPw_3-qOsLWJ"
};

// UI UTILITIES
const hidePreloader = (delay = 0.5) => {
    const loader = document.getElementById('preloader');
    if (!loader) return;
    if ((window as any).gsap) {
        (window as any).gsap.to(loader, { opacity: 0, duration: 0.6, delay, onComplete: () => {
            loader.style.display = 'none';
        }});
    } else {
        setTimeout(() => loader.style.display = 'none', delay * 1000);
    }
};

const showToast = (msg: string) => {
    const t = document.getElementById('toast');
    const tm = document.getElementById('toast-message');
    if (!t || !tm) return;
    tm.innerText = msg;
    t.style.transform = 'translate(-50%, 100px)';
    setTimeout(() => t.style.transform = 'translate(-50%, -150%)', 3000);
};

// GLOBAL APP STATE
const app: any = {
    data: { events: [], tickets: [], user: null, role: 'attendee', orgEvents: [] },
    selectedEvent: null,
    selectedTier: null,
    supabase: null,
    scanner: null,
    authMode: 'login',

    async init() {
        console.log("App initializing...");
        const status = document.getElementById('preloader-status');
        
        const safetyTimer = setTimeout(() => {
            console.warn("Safety timeout triggered.");
            hidePreloader(0);
        }, 4000);

        try {
            this.updateAuthUI();

            if (!SUPABASE_CONFIG.url || SUPABASE_CONFIG.url.includes("YOUR_")) {
                throw new Error("Missing Supabase Configuration");
            }

            this.supabase = (window as any).supabase.createClient(SUPABASE_CONFIG.url, SUPABASE_CONFIG.anonKey);
            
            if (status) status.innerText = "Checking authentication...";
            const { data: { session } } = await this.supabase.auth.getSession();
            
            if (session) {
                this.data.user = session.user;
                const { data: profile } = await this.supabase.from('profiles').select('*').eq('id', session.user.id).single();
                if (profile) this.data.role = profile.role;
            }

            if (status) status.innerText = "Loading event list...";
            await this.fetchEvents();
            
            this.updateAuthUI();
            this.renderHome();

            this.supabase.auth.onAuthStateChange((event: string, session: any) => {
                if (event === 'SIGNED_IN' && session) {
                    this.data.user = session.user;
                    this.updateAuthUI();
                    this.renderHome();
                } else if (event === 'SIGNED_OUT') {
                    this.data.user = null;
                    window.location.reload();
                }
            });

            clearTimeout(safetyTimer);
            hidePreloader(0.2);

        } catch (err: any) {
            console.error("Initialization Failed:", err);
            this.updateAuthUI(); 
            this.renderHome(); 
            if (status) status.innerText = "Setup Required. See console.";
            hidePreloader(2);
            setTimeout(() => showToast("⚠️ App requires Supabase setup to function."), 2500);
        }
    },

    async fetchEvents() {
        if (!this.supabase) return;
        const { data } = await this.supabase.from('events').select('*').order('date', { ascending: true });
        this.data.events = data || [];
    },

    async fetchTickets() {
        if (!this.data.user || !this.supabase) return;
        const { data } = await this.supabase.from('tickets').select('*, events(*)').eq('buyer_id', this.data.user.id).neq('status', 'transferred');
        this.data.tickets = data || [];
    },

    async fetchOrgEvents() {
        if (!this.data.user || !this.supabase) return;
        const { data } = await this.supabase.from('events').select('*, tickets(count)').eq('organizer_id', this.data.user.id);
        this.data.orgEvents = data || [];
    },

    updateAuthUI() {
        const btn = document.getElementById('home-auth-btn');
        const msg = document.getElementById('home-welcome-msg');
        if (!btn || !msg) return;

        if (this.data.user) {
            msg.innerText = `Hi, ${this.data.user.email.split('@')[0]}`;
            btn.innerHTML = `<div class="w-10 h-10 rounded-full bg-blue-600 text-white font-bold flex items-center justify-center border-2 border-white/20 shadow-sm">${this.data.user.email[0].toUpperCase()}</div>`;
        } else {
            msg.innerText = "Welcome Guest";
            btn.innerHTML = `<button onclick="app.openLoginModal('login')" class="text-blue-600 font-bold bg-blue-50 px-4 py-2 rounded-full text-xs transition active:scale-95 shadow-sm border border-blue-100">Sign In</button>`;
        }
    },

    navigate(viewId: string) {
        if (!this.data.user && ['wallet', 'scan', 'organizer'].includes(viewId)) {
            return this.openLoginModal('login');
        }
        document.querySelectorAll('.view-section').forEach(v => v.classList.remove('active'));
        const target = document.getElementById(`view-${viewId}`);
        if (target) {
            target.classList.add('active');
            (window as any).gsap?.fromTo(target, { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.3 });
        }
        if (viewId === 'wallet') this.renderWallet();
        if (viewId === 'organizer') this.renderOrganizer();
        if (viewId === 'home') this.renderHome();
    },

    renderHome() {
        const container = document.getElementById('events-container');
        if (!container) return;
        container.innerHTML = '';

        if (this.data.events.length === 0) {
            const empty = document.createElement('div');
            empty.className = 'text-center py-20 opacity-30 flex flex-col items-center';
            empty.innerHTML = `<i class="fa-solid fa-calendar-xmark text-4xl mb-4"></i><p class="font-bold tracking-tight">No upcoming events found</p>`;
            container.appendChild(empty);
            return;
        }

        this.data.events.forEach((event: any) => {
            const el = document.createElement('div');
            el.className = 'event-card cursor-pointer transition-transform active:scale-95 mb-6';
            el.style.backgroundImage = `url(${event.image_url || 'https://picsum.photos/400/200'})`;
            el.onclick = () => this.openEventDetail(event);
            el.innerHTML = `
                <div class="relative z-10 flex flex-col h-full">
                    <span class="text-[9px] font-bold uppercase tracking-widest opacity-70 mb-1">${event.date}</span>
                    <h3 class="text-2xl font-bold mt-1 leading-tight">${event.title}</h3>
                    <div class="mt-auto flex justify-between items-center">
                        <div class="flex items-center gap-2">
                           <i class="fa-solid fa-location-dot text-[9px] opacity-60"></i>
                           <span class="text-[10px] font-medium opacity-80">${event.location}</span>
                        </div>
                        <span class="bg-white/20 px-3 py-1 rounded-full text-[10px] font-bold tracking-tight backdrop-blur-md border border-white/10">R ${event.price}</span>
                    </div>
                </div>`;
            container.appendChild(el);
        });
    },

    openEventDetail(event: any) {
        this.selectedEvent = event;
        const tiers = event.ticket_types || [{ label: 'General Admission', price: event.price }];
        this.selectedTier = tiers[0];

        const title = document.getElementById('ed-title');
        const desc = document.getElementById('ed-desc');
        const hero = document.getElementById('ed-hero');
        const types = document.getElementById('ticket-type-options');
        
        if (title) title.innerText = event.title;
        if (desc) desc.innerText = event.description || "Experience an unforgettable journey of music and community.";
        if (hero) hero.style.backgroundImage = `url(${event.image_url})`;
        
        if (types) {
            types.innerHTML = '';
            tiers.forEach((tier: any) => {
                const btn = document.createElement('button');
                btn.className = 'ticket-tier w-full flex justify-between items-center px-4 py-4';
                btn.innerHTML = `<span class="font-bold text-sm">${tier.label}</span><span class="font-black text-blue-600">R ${tier.price}</span>`;
                btn.onclick = () => {
                    this.selectedTier = tier;
                    types.querySelectorAll('.ticket-tier').forEach(b => b.classList.remove('active'));
                    btn.classList.add('active');
                };
                types.appendChild(btn);
            });
            if (types.firstChild) (types.firstChild as HTMLElement).classList.add('active');
        }

        document.getElementById('modal-event-detail')?.classList.remove('hidden');
        (window as any).gsap?.to('#event-modal-content', { y: 0, duration: 0.5, ease: "power3.out" });
    },

    closeEventDetail() {
        (window as any).gsap?.to('#event-modal-content', { y: '100%', duration: 0.3, onComplete: () => {
            document.getElementById('modal-event-detail')?.classList.add('hidden');
        }});
    },

    async initiatePurchase() {
        if (!this.data.user) return this.openLoginModal('login');
        if (!this.supabase) return showToast("DB not configured");
        
        showToast("Securing your ticket...");
        const { error } = await this.supabase.from('tickets').insert([{
            event_id: this.selectedEvent.id,
            buyer_id: this.data.user.id,
            attendee_name: this.data.user.email.split('@')[0],
            attendee_email: this.data.user.email,
            tier_label: this.selectedTier.label,
            price_paid: this.selectedTier.price,
            status: 'valid'
        }]);
        if (error) showToast(error.message);
        else {
            showToast("Success! Enjoy the event.");
            this.closeEventDetail();
            this.navigate('wallet');
        }
    },

    async renderWallet() {
        await this.fetchTickets();
        const container = document.getElementById('wallet-container');
        if (!container) return;
        container.innerHTML = '';
        if (this.data.tickets.length === 0) {
            document.getElementById('wallet-empty')?.classList.remove('hidden');
            return;
        }
        document.getElementById('wallet-empty')?.classList.add('hidden');
        this.data.tickets.forEach((ticket: any, i: number) => {
            const el = document.createElement('div');
            el.className = 'ticket-card cursor-pointer shadow-xl';
            el.style.marginTop = i > 0 ? '-120px' : '0';
            el.style.zIndex = (100 - i).toString();
            el.style.backgroundImage = `url(${ticket.events.image_url})`;
            el.onclick = () => this.openTicketDetail(ticket);
            el.innerHTML = `
                <div class="ticket-notch notch-left"></div><div class="ticket-notch notch-right"></div>
                <div class="relative z-10">
                    <span class="text-[9px] font-bold opacity-70 uppercase tracking-widest">${ticket.events.date}</span>
                    <h3 class="text-xl font-black leading-tight">${ticket.events.title}</h3>
                    <div class="flex justify-between mt-8 items-center">
                        <span class="text-xs font-mono opacity-60 tracking-widest">${ticket.public_id}</span>
                        <div class="w-10 h-10 bg-white/20 rounded-xl flex items-center justify-center backdrop-blur-md">
                            <i class="fa-solid fa-qrcode text-lg"></i>
                        </div>
                    </div>
                </div>`;
            container.appendChild(el);
        });
    },

    openTicketDetail(ticket: any) {
        this.selectedTicket = ticket;
        const title = document.getElementById('td-event-title');
        const tid = document.getElementById('td-ticket-id');
        const qr = document.getElementById('qrcode');
        if (title) title.innerText = ticket.events.title;
        if (tid) tid.innerText = `Ticket Ref: ${ticket.public_id}`;
        if (qr) {
            qr.innerHTML = '';
            new (window as any).QRCode(qr, { text: ticket.public_id, width: 180, height: 180 });
        }
        document.getElementById('modal-ticket-detail')?.classList.remove('hidden');
        (window as any).gsap?.to('#ticket-modal-content', { y: 0, duration: 0.5, ease: "power3.out" });
    },

    closeTicketDetail() {
        (window as any).gsap?.to('#ticket-modal-content', { y: '100%', duration: 0.3, onComplete: () => {
            document.getElementById('modal-ticket-detail')?.classList.add('hidden');
        }});
    },

    async transferTicket() {
        const email = prompt("Enter recipient email:");
        if (!email) return;
        const name = prompt("Enter recipient name:");
        if (!name) return;

        showToast("Processing transfer...");
        const { data, error } = await this.supabase.rpc('transfer_ticket', {
            p_public_id: this.selectedTicket.public_id,
            p_to_email: email,
            p_to_name: name
        });

        if (error || !data.success) showToast(error?.message || data?.message || "Transfer failed");
        else {
            showToast("Ticket transferred successfully!");
            this.closeTicketDetail();
            this.renderWallet();
        }
    },

    renderOrganizer() {
        this.fetchOrgEvents().then(() => {
            const container = document.getElementById('org-events-list');
            if (!container) return;
            container.innerHTML = '';
            if (this.data.orgEvents.length === 0) {
                container.innerHTML = '<p class="text-center opacity-30 py-10">No events created yet.</p>';
                return;
            }
            this.data.orgEvents.forEach((ev: any) => {
                const el = document.createElement('div');
                el.className = 'bg-white p-4 rounded-2xl shadow-sm border border-gray-100 flex justify-between items-center';
                el.innerHTML = `
                    <div>
                        <h4 class="font-bold text-sm">${ev.title}</h4>
                        <p class="text-[10px] text-gray-400 uppercase font-bold tracking-wider">${ev.date}</p>
                    </div>
                    <div class="text-right">
                        <div class="text-blue-600 font-black text-lg">${ev.tickets?.[0]?.count || 0}</div>
                        <p class="text-[8px] uppercase font-bold text-gray-300">Sold</p>
                    </div>
                `;
                container.appendChild(el);
            });
        });
    },

    async openCreateEvent() {
        const title = prompt("Event Title:");
        if (!title) return;
        const date = prompt("Date (YYYY-MM-DD):");
        if (!date) return;
        const price = prompt("Base Price (Numeric):");
        if (!price) return;
        
        showToast("Creating event...");
        const { error } = await this.supabase.from('events').insert([{
            title, date, price: parseFloat(price), 
            location: "Main Arena",
            organizer_id: this.data.user.id
        }]);

        if (error) showToast(error.message);
        else {
            showToast("Event created!");
            this.fetchEvents();
            this.renderOrganizer();
        }
    },

    openLoginModal(mode = 'login') {
        this.authMode = mode;
        const modal = document.getElementById('modal-login');
        if (!modal) return;
        
        const modalContent = modal.querySelector('.bg-white');
        if (modalContent) {
            modalContent.innerHTML = `
                <h3 class="text-2xl font-black text-center mb-2 tracking-tight">${this.authMode === 'login' ? 'Welcome Back' : 'Create Account'}</h3>
                <p class="text-[11px] text-center text-gray-400 mb-8 uppercase tracking-widest font-bold">${this.authMode === 'login' ? 'Sign in to continue' : 'Join Yilama Events'}</p>
                
                <div class="space-y-4 mb-8">
                    <input type="email" id="auth-email" placeholder="Email Address" class="w-full p-4 bg-gray-50 border border-gray-100 rounded-2xl focus:outline-none focus:ring-2 focus:ring-blue-500/20 text-sm">
                    <button onclick="app.handleAuth()" class="w-full bg-blue-600 text-white py-4 rounded-2xl font-black text-xs uppercase tracking-widest shadow-xl transition active:scale-95">
                        ${this.authMode === 'login' ? 'Sign In' : 'Sign Up'}
                    </button>
                </div>

                <div class="flex items-center gap-4 mb-6 opacity-30">
                    <div class="h-[0.5px] bg-black flex-1"></div>
                    <span class="text-[9px] font-bold uppercase tracking-widest">Social Connect</span>
                    <div class="h-[0.5px] bg-black flex-1"></div>
                </div>

                <div class="flex justify-center gap-4 mb-8">
                    <button onclick="app.showToast('Google login coming soon')" class="w-12 h-12 bg-gray-50 rounded-full flex items-center justify-center text-lg border border-gray-100 active:scale-90 transition shadow-sm">
                        <i class="fa-brands fa-google text-red-500"></i>
                    </button>
                    <button onclick="app.showToast('Apple login coming soon')" class="w-12 h-12 bg-gray-50 rounded-full flex items-center justify-center text-2xl border border-gray-100 active:scale-90 transition shadow-sm">
                        <i class="fa-brands fa-apple text-black"></i>
                    </button>
                    <button onclick="app.showToast('Facebook login coming soon')" class="w-12 h-12 bg-gray-50 rounded-full flex items-center justify-center text-lg border border-gray-100 active:scale-90 transition shadow-sm">
                        <i class="fa-brands fa-facebook-f text-blue-600"></i>
                    </button>
                </div>

                <p class="text-center text-xs text-gray-400">
                    ${this.authMode === 'login' ? "Don't have an account?" : "Already have an account?"} 
                    <button onclick="app.openLoginModal('${this.authMode === 'login' ? 'signup' : 'login'}')" class="text-blue-600 font-black ml-1 uppercase tracking-tighter">
                        ${this.authMode === 'login' ? 'Sign Up' : 'Sign In'}
                    </button>
                </p>
            `;
        }
        
        modal.classList.remove('hidden');
    },

    closeLoginModal() { document.getElementById('modal-login')?.classList.add('hidden'); },
    
    async handleAuth() {
        const email = (document.getElementById('auth-email') as HTMLInputElement).value;
        if (!email) return showToast("Please enter your email");
        if (!this.supabase) return showToast("DB not configured");

        const { error } = await this.supabase.auth.signInWithOtp({ email });
        if (error) showToast(error.message);
        else showToast("Magic link sent! Check your inbox.");
        this.closeLoginModal();
    },

    async logout() { if(this.supabase) await this.supabase.auth.signOut(); },

    async startScanner() {
        this.scanner = new (window as any).Html5Qrcode("reader");
        try {
            await this.scanner.start({ facingMode: "environment" }, { fps: 10, qrbox: 250 }, (id: string) => this.validateTicket(id));
        } catch (e) { showToast("Camera access was blocked"); }
    },

    async validateTicket(id: string) {
        if (this.scanner) await this.scanner.pause();
        if (!this.supabase) return showToast("DB not configured");

        const { data } = await this.supabase.rpc('redeem_ticket', { p_public_id: id, p_device_id: 'BROWSER_PRO_SCAN' });
        
        const overlay = document.getElementById('scan-result-overlay');
        const icon = document.getElementById('scan-icon');
        const title = document.getElementById('scan-title');
        
        if (overlay && icon && title) {
            overlay.classList.remove('hidden');
            if (data?.status === 'approved') {
                icon.innerHTML = '<i class="fa-solid fa-circle-check text-green-500"></i>'; 
                title.innerText = "Access Granted!";
            } else {
                icon.innerHTML = '<i class="fa-solid fa-circle-xmark text-red-500"></i>'; 
                title.innerText = data?.message || "Invalid Ticket";
            }
        }
    },

    closeScanResult() {
        document.getElementById('scan-result-overlay')?.classList.add('hidden');
        if (this.scanner) this.scanner.resume();
    },

    filterEvents() {
        const query = (document.getElementById('search-input') as HTMLInputElement).value.toLowerCase();
        const container = document.getElementById('events-container');
        if (!container) return;
        
        this.renderHome();
        
        const eventCards = container.querySelectorAll('.event-card');
        eventCards.forEach((card: any, idx) => {
            const event = this.data.events[idx];
            if (event && !event.title.toLowerCase().includes(query)) {
                card.style.display = 'none';
            }
        });
    },

    manualCheckIn() {
        const id = (document.getElementById('manual-ticket-id') as HTMLInputElement).value;
        if (!id) return;
        this.validateTicket(id);
    }
};

(window as any).app = app;
window.addEventListener('DOMContentLoaded', () => app.init());
