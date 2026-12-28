import CustomerAccount from './CustomerAccount'
import {normalizeInstagram} from './customerAccountModel'
import type {CustomerAppointment} from './customerAccountModel'
import {Rewards,Stamps} from './Rewards'
import { ChristmasGreeting } from './ChristmasGreeting'
import { NotificationScopePicker } from './NotificationScopePicker'
import { WhatsAppAiDashboard } from './WhatsAppAiDashboard'
import { RecoveryDashboard, WaitlistJoin } from './RecoveryDashboard'
import {PanelTheme,WeekBrief} from './WeekBrief'
import { OwnerReports } from './OwnerReports'
import Landing from './Landing'
 import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import {
  ArrowRight, CalendarDays, CheckCircle2, Clock3, Copy, LogOut,
  Menu, Plus, Scissors, Settings, Share2, ShieldCheck, Users, Wallet,
  X, LoaderCircle, ExternalLink, Link as LinkIcon, LayoutDashboard, CalendarCheck,
  Store, Sparkles, ImagePlus, ChevronLeft, ChevronRight, Package, Tags, ReceiptText, TrendingUp,
  MessageCircle, Instagram, UserRound, Bell, Smartphone, QrCode, Share, MoreVertical, Home, HelpCircle, Check, AlertTriangle
} from 'lucide-react'
import { supabase } from './lib/supabase'
import OnboardingAssistant from './OnboardingAssistant'
import IphoneTutorialVideo from './IphoneTutorialVideo'
import LiveAvailability from './LiveAvailability'
import { AgendaGrid } from './AgendaGrid'
import { AgendaFullscreenPanel } from './AgendaFullscreenPanel'
import { CustomerNameSearch } from './CustomerNameSearch'
import { useAgendaDay } from './useAgendaDay'
import { nationalPhone } from './agendaGridModel'

type OpeningDay = { closedDates?: string[]; enabled: boolean; start: string; end: string; breakEnabled?: boolean; breakStart?: string; breakEnd?: string }
type OpeningHours = Record<string, OpeningDay>
const weekDays = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado']
const defaultOpeningHours = (): OpeningHours => Object.fromEntries(weekDays.map((_, day) => [String(day), { enabled: day !== 0, start: '08:00', end: '21:00', breakEnabled: true, breakStart: '12:00', breakEnd: '13:30' }]))
const normalizedOpeningHours = (input: unknown): OpeningHours => {
  const data = input && typeof input === 'object' ? input as Record<string, Partial<OpeningDay>> : {}
  return Object.fromEntries(weekDays.map((_, day) => {
    const item = data[String(day)]
    return [String(day), { closedDates: Array.isArray(item?.closedDates) ? item.closedDates.filter(d=>typeof d==='string' && /^\d{4}-\d{2}-\d{2}$/.test(d)) : [], enabled: typeof item?.enabled === 'boolean' ? item.enabled : day !== 0, start: item?.start || '08:00', end: item?.end || '21:00', breakEnabled: item?.breakEnabled ?? ((item?.start || '08:00') < '12:00' && (item?.end || '21:00') > '13:30'), breakStart: item?.breakStart || '12:00', breakEnd: item?.breakEnd || '13:30' }]
  }))
}
const dayKey = (date: string) => String(new Date(date + 'T12:00:00Z').getUTCDay())
const closedOn = (hours: OpeningHours, date: string) => {
  const day = hours[dayKey(date)]
  return !day?.enabled || !!day.closedDates?.includes(date)
}
const isWithinOpeningHours = (hours: OpeningHours, date: string, time: string, duration: number) => {
  const day = dayKey(date)
  const config = hours[String(day)]
  if (closedOn(hours,date)) return false
  const toMinutes = (value: string) => { const [h,m] = value.split(':').map(Number); return h * 60 + m }
  const start = toMinutes(time)
  return start >= toMinutes(config.start) && start + duration <= toMinutes(config.end) && (!config.breakEnabled || start + duration <= toMinutes(config.breakStart || '12:00') || start >= toMinutes(config.breakEnd || '13:30'))
}
type PublicTheme = 'light' | 'dark'
const normalizePublicTheme = (value: unknown): PublicTheme => value === 'dark' ? 'dark' : 'light'
type Shop = { public_theme?: PublicTheme; opening_hours?: OpeningHours; id: string; name: string; slug: string; phone?: string | null; instagram_url?:string|null; timezone?: string; description?: string | null; address?: string | null; logo_url?: string | null; cover_url?: string | null; theme_color?: string | null }
type Barber = { id: string; name: string; active: boolean; photo_url?: string | null; commission_percent?: number; user_id?: string | null; notifications_enabled?: boolean }
type Service = { id: string; name: string; description?: string | null; price: number; duration_minutes: number; active: boolean; photo_url?: string | null }
type Appointment = {
  id: string; client_name: string; client_phone: string; starts_at: string; ends_at: string;
  status: 'pending' | 'confirmed' | 'cancelled' | 'completed' | 'no_show';
  barber_id: string; service_id: string; notes?: string | null; price_at_booking?: number | null;
  payment_method?: 'dinheiro' | 'credito' | 'debito' | 'pix' | 'outro' | null; discount_amount?: number | null; discount_reason?: string | null
}
type ProductCategory = { id: string; name: string }
type Product = { id: string; name: string; category_id: string | null; price: number; cost_price: number; stock_quantity: number; min_stock: number; active: boolean }
type ProductSale = { id: string; product_name: string; quantity: number; unit_price: number; cost_at_sale: number; total: number; created_at: string }
type ShopExpense = { id: string; description: string; category: string; amount: number; expense_date: string }
function shopNumber(phone?:string|null){
 const digits=(phone||'').replace(/\D/g,'').replace(/^0/,'')
 const national=/^55\d{10,11}$/.test(digits)?digits.slice(2):digits
 return /^[1-9]\d[2-9]\d{7,8}$/.test(national)?'55'+national:''
}
function ShopWhatsApp({phone,when}:{phone?:string|null;when?:string}){
 const number=shopNumber(phone)
 if(!number)return null
 const message=when?'Olá! Gostaria de falar sobre meu agendamento de '+when+'.':'Olá! Gostaria de tirar uma dúvida sobre os agendamentos.'
 return <a className="btn btn-full" style={{background:'#107647',color:'#fff',display:'flex',alignItems:'center',justifyContent:'center',gap:8,margin:'12px auto',minHeight:46,whiteSpace:'normal',textAlign:'center',textDecoration:'none'}} href={'https://wa.me/'+number+'?text='+encodeURIComponent(message)} target="_blank" rel="noopener noreferrer"><MessageCircle size={19}/>Falar com a barbearia pelo WhatsApp</a>
}

type PublicShop = Shop & { services: Service[]; barbers: Barber[] }
type PublicProduct = { id: string; name: string; description?: string | null; price: number; photo_url?: string | null; category?: string | null }
type CrmCustomer = { id: string; full_name: string; phone: string; notes: string; preferred_services: string[]; total_visits: number; no_show_count: number; loyalty_points: number; last_visit_at?: string | null }
type ShopPlan = { plan_code: 'inicio' | 'premium' | 'definitivo'; status: string; trial_ends_at: string | null; current_period_end?: string | null }
const planLimits = { inicio: { barbers: 2, identityChanges: 2 }, premium: { barbers: 4, identityChanges: 4 }, definitivo: { barbers: Infinity, identityChanges: 4 } } as const
const planNames = { inicio: 'Inicial', premium: 'Intermediário', definitivo: 'Definitivo' } as const
type CutPlan = {id:string;name:string;description?:string|null;price:number;cuts_per_month:number;active?:boolean;eligible_service_id?:string|null;service_name?:string}
type CutMembership = {id:string;plan_id:string;plan_name:string;client_name:string;client_phone:string;payment_method:string;status:string;price_paid:number;cuts_limit:number;requested_at:string;activated_at?:string|null;ends_at?:string|null;used:number}
type Tab = 'overview' | 'subscriptions' | 'appointments' | 'crm' | 'barbers' | 'services' | 'products' | 'accounting' | 'plan' | 'whatsapp-ai' | 'recovery' | 'notifications' | 'hours' | 'settings'
const money = (value: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(value || 0))
const localDate = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
const formatDate = (value: string) => new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeZone: 'America/Sao_Paulo' }).format(new Date(value))
const formatTime = (value: string) => new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' }).format(new Date(value))
const slugify = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
const friendlyError = (error: unknown, fallback = 'Não foi possível concluir esta operação. Confira os dados e tente novamente.') => {
  const value = error as { message?: string; code?: string; details?: string } | null
  const code = value?.code || ''
  const raw = (value?.message || (error instanceof Error ? error.message : '') || '').toLowerCase()

  if (code === '23505' || raw.includes('duplicate key') || raw.includes('already exists')) return 'Este cadastro já existe. Confira as informações e tente novamente.'
  if (code === '23503' || raw.includes('foreign key')) return 'Não foi possível encontrar um dos dados relacionados. Atualize a página e tente novamente.'
  if (code === '23502' || raw.includes('not-null')) return 'Preencha todos os campos obrigatórios.'
  if (code === '23514' || raw.includes('check constraint')) return 'Um dos valores informados não é válido. Revise os campos.'
  if (code === '42501' || raw.includes('row-level security') || raw.includes('permission denied')) return 'Você não tem permissão para realizar esta ação. Confira seu acesso à barbearia.'
  if (raw.includes('email_exists') || raw.includes('already been registered') || raw.includes('user already registered')) return 'Este e-mail já está cadastrado em outra conta. Utilize outro e-mail ou solicite a recuperação do acesso existente.'
  if (raw.includes('invalid login credentials')) return 'E-mail ou senha incorretos. Confira os dados e tente novamente.'
  if (raw.includes('password') && (raw.includes('at least') || raw.includes('characters') || raw.includes('weak'))) return 'A senha precisa ter pelo menos 8 caracteres e atender aos requisitos de segurança.'
  if (raw.includes('jwt') || raw.includes('token') || raw.includes('session')) return 'Sua sessão expirou. Entre novamente na sua conta.'
  if (raw.includes('network') || raw.includes('fetch')) return 'Não foi possível conectar ao sistema. Verifique sua internet e tente novamente.'
  if (raw.includes('período de teste terminou') || raw.includes('periodo de teste terminou')) return 'Seu período de teste terminou. Escolha um plano para continuar.'
  if (raw.includes('assinatura inativa')) return 'Sua assinatura está inativa. Escolha um plano para continuar.'
  if (raw.includes('permite até') || raw.includes('profissionais ativos')) return value?.message || 'Você atingiu o limite de profissionais do seu plano.'
  if (raw.includes('duplicate') || raw.includes('unique constraint')) return 'Este cadastro já existe. Confira as informações e tente novamente.'
  return fallback
}
const messageOf = (error: unknown) => friendlyError(error, 'Ocorreu um erro inesperado. Tente novamente em instantes.')
const today = () => localDate(new Date())

function Brand({ light = false }: { light?: boolean }) {
  return <div className={light ? 'brand brand-light' : 'brand'}><span className="brand-mark"><Scissors size={19} /></span><span>agenda<span className="brand-accent">kopcode</span></span></div>
}

const requestPersistentDeviceStorage = () => {
  try { if (navigator.storage?.persist) void navigator.storage.persist().catch(() => undefined) } catch { /* armazenamento normal continua disponível */ }
}
const validCustomerPhone = (value: string) => /^(1[1-9]|2[12478]|3[1-578]|4[1-9]|5[1345]|6[1-9]|7[134579]|8[1-9]|9[1-9])9[0-9]{8}$/.test(value.replace(/\D/g, ''))
const customerToken = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2, '0')).join('')
type CustomerDevice = { name: string; phone: string; token: string }
function readCustomer(slug: string | null): CustomerDevice | null {
  if (!slug) return null
  try { const p = JSON.parse(localStorage.getItem('agenda-customer-v1:' + slug) || 'null'); return p && typeof p.name === 'string' && typeof p.phone === 'string' && validCustomerPhone(p.phone) && /^[a-f0-9]{64}$/.test(p.token) ? p : null } catch { return null }
}
function App() {
  const pathParts = window.location.pathname.split('/').filter(Boolean)
  const publicSlug = pathParts[0] === 'b' ? pathParts[1] : null
  const isBarberPortal = pathParts[0] === 'barber'
  const [session, setSession] = useState<any>(null)
  const [authReady, setAuthReady] = useState(false)
  const [authMode, setAuthMode] = useState<'login' | 'signup'>(isBarberPortal ? 'login' : 'signup')
  const [authEmail, setAuthEmail] = useState(() => { try { return localStorage.getItem('agenda-staff-email') || '' } catch { return '' } })
  const [authPassword, setAuthPassword] = useState('')
  const [resetRequestBusy,setResetRequestBusy] = useState(false)
  const [authName, setAuthName] = useState('')
  const [authShopName, setAuthShopName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [whatsappQr, setWhatsappQr] = useState('')
  const [whatsappInstance, setWhatsappInstance] = useState('')
  const [whatsappBusy, setWhatsappBusy] = useState(false)
  const [whatsappMethod, setWhatsappMethod] = useState<'qr' | 'pairing'>('qr')
  const [whatsappPhone, setWhatsappPhone] = useState('')
  const [whatsappPairingCode, setWhatsappPairingCode] = useState('')
  const [whatsappConnected, setWhatsappConnected] = useState(false)
  const [whatsappLinkedMasked, setWhatsappLinkedMasked] = useState('')
  const [whatsappConnectionState, setWhatsappConnectionState] = useState('')
  const [whatsappPairingGeneratedAt, setWhatsappPairingGeneratedAt] = useState<number | null>(null)
  const [shop, setShop] = useState<Shop | null>(null)
  const [barberProfile, setBarberProfile] = useState<Barber | null>(null)
  const [barberAppointmentOpen, setBarberAppointmentOpen] = useState(false)
  const [adminAppointmentOpen, setAdminAppointmentOpen] = useState(false)
  const [adminAppointmentBusy, setAdminAppointmentBusy] = useState(false)
  const [adminAppointmentBarber, setAdminAppointmentBarber] = useState('')
  const [adminCutMembership,setAdminCutMembership] = useState('')
  const [barberCutMembership,setBarberCutMembership] = useState('')
  const [adminAppointmentService, setAdminAppointmentService] = useState('')
  const [adminAppointmentName, setAdminAppointmentName] = useState('')
  const [adminAppointmentPhone, setAdminAppointmentPhone] = useState('')
  const [adminAppointmentDate, setAdminAppointmentDate] = useState(today())
  const [adminAppointmentTime, setAdminAppointmentTime] = useState('')
  const [adminAppointmentNotes, setAdminAppointmentNotes] = useState('')
  const [adminAppointmentError, setAdminAppointmentError] = useState('')
  const [barberAppointmentEditing, setBarberAppointmentEditing] = useState<Appointment | null>(null)
  const [barberAppointmentBusy, setBarberAppointmentBusy] = useState(false)
  const [barberAppointmentName, setBarberAppointmentName] = useState('')
  const [barberAppointmentPhone, setBarberAppointmentPhone] = useState('')
  const [barberAppointmentDate, setBarberAppointmentDate] = useState(today())
  const [barberAppointmentTime, setBarberAppointmentTime] = useState('09:00')
  const [barberAppointmentService, setBarberAppointmentService] = useState('')
  const [barberAppointmentStatus, setBarberAppointmentStatus] = useState<'pending' | 'confirmed' | 'cancelled'>('confirmed')
  const [barberAppointmentNotes, setBarberAppointmentNotes] = useState('')
  const [barberEmail, setBarberEmail] = useState('')
  const [barberPassword, setBarberPassword] = useState('')
  const [barberLoginLink, setBarberLoginLink] = useState('')
  const [shopNameInput, setShopNameInput] = useState('')
  const [shopPhoneInput, setShopPhoneInput] = useState('')
  const [shopInstagramInput,setShopInstagramInput]=useState('')
  const [shopSlugInput, setShopSlugInput] = useState('')
  const [shopDescriptionInput, setShopDescriptionInput] = useState('')
  const [shopAddressInput, setShopAddressInput] = useState('')
  const [shopLogoUrlInput, setShopLogoUrlInput] = useState('')
  const [shopCoverUrlInput, setShopCoverUrlInput] = useState('')
  const [shopThemeInput, setShopThemeInput] = useState('#d9b77b')
  const [shopPublicThemeInput, setShopPublicThemeInput] = useState<PublicTheme>('light')
  const [shopHoursInput, setShopHoursInput] = useState<OpeningHours>(defaultOpeningHours)
  const hoursEditing = useRef(false)
  const hoursShopId = useRef<string | null>(null)
  const hoursVersion = useRef(0)
  const [hoursSaving, setHoursSaving] = useState(false)
  const [hoursMessage, setHoursMessage] = useState('')
  const editHours = (update: (current: OpeningHours) => OpeningHours) => { hoursEditing.current = true; setHoursMessage(''); setShopHoursInput(update) }
  const [closingDate,setClosingDate] = useState(today)
  const closingKey = dayKey(closingDate)
  const chosenDay = shopHoursInput[closingKey]
  const recurringLabels = ['todos os domingos','todas as segundas-feiras','todas as terças-feiras','todas as quartas-feiras','todas as quintas-feiras','todas as sextas-feiras','todos os sábados']
  const setDateClosed = (date: string, close: boolean) => editHours(current => {
    const key = dayKey(date)
    const day = current[key]
    const dates = (day.closedDates || []).filter(d=>d!==date)
    if (close) dates.push(date)
    return {...current,[key]:{...day,closedDates:dates.sort()}}
  })
  const [publicHours, setPublicHours] = useState<OpeningHours>(defaultOpeningHours)
  const [barbers, setBarbers] = useState<Barber[]>([])
  const [services, setServices] = useState<Service[]>([])
  const [appointments, setAppointments] = useState<Appointment[]>([])
  const [crmCustomers, setCrmCustomers] = useState<CrmCustomer[]>([])
  const [bookingCustomers, setBookingCustomers] = useState<{id:string;full_name:string;phone:string}[]>([])
  const [adminSelectedCustomer, setAdminSelectedCustomer] = useState('')
  const [barberSelectedCustomer, setBarberSelectedCustomer] = useState('')
  const [shopPlan, setShopPlan] = useState<ShopPlan | null>(null)
  const [paymentBusy, setPaymentBusy] = useState(false)
  const [paymentOrder, setPaymentOrder] = useState('')
  const [paymentStatus, setPaymentStatus] = useState('')
  const [monthlyIdentityChanges, setMonthlyIdentityChanges] = useState(0)
  const [upgradeOffer, setUpgradeOffer] = useState<{ feature: string; requiredPlan: 'premium' | 'definitivo'; detail: string } | null>(null)
  const [tab, setTab] = useState<Tab>('overview')
  const [publicShop, setPublicShop] = useState<PublicShop | null>(null)
  const [publicProducts, setPublicProducts] = useState<PublicProduct[]>([])
  const [cutPublicPlans,setCutPublicPlans] = useState<CutPlan[]>([])
  const [cutCustomerMemberships,setCutCustomerMemberships] = useState<CutMembership[]>([])
  const [cutSelectedMembership,setCutSelectedMembership] = useState('')
  const [cutRequestMethod,setCutRequestMethod] = useState('pix')
  const [cutPublicBusy,setCutPublicBusy] = useState(false)
  const [cutPublicMessage,setCutPublicMessage] = useState('')
  const [cutPlans,setCutPlans] = useState<CutPlan[]>([])
  const [cutMembers,setCutMembers] = useState<CutMembership[]>([])
  const [cutPlanName,setCutPlanName] = useState('Plano mensal de cortes')
  const [cutPlanPrice,setCutPlanPrice] = useState('120')
  const [cutPlanService,setCutPlanService] = useState('')
  const [cutPlanLimit,setCutPlanLimit] = useState('4')
  const [cutPlanDescription,setCutPlanDescription] = useState('')
  const [cutBusy,setCutBusy] = useState(false)
  const [cutMessage,setCutMessage] = useState('')
  const [publicService, setPublicService] = useState('')
  const [publicBarber, setPublicBarber] = useState('')
  const [publicDate, setPublicDate] = useState(today())
  const [publicTime, setPublicTime] = useState('')
  const [customer, setCustomer] = useState<CustomerDevice | null>(() => readCustomer(publicSlug || null))
  const [publicName, setPublicName] = useState(customer?.name || '')
  const [publicPhone, setPublicPhone] = useState(customer?.phone || '')
  const customerTokenRef=useRef(customer?.token)
  customerTokenRef.current=customer?.token
  const [membershipError,setMembershipError]=useState(false)
  const [membershipLoading,setMembershipLoading]=useState(true)
  const [profileError, setProfileError] = useState('')
  const [registrationPurpose,setRegistrationPurpose]=useState<'waitlist'|'subscription'|null>(null)
  const saveCustomer = (event: FormEvent) => {
    event.preventDefault()
    if (publicName.trim().length < 2 || !validCustomerPhone(publicPhone)) { setProfileError('Informe seu nome e um celular válido com DDD.'); return null }
    const p = { name: publicName.trim(), phone: publicPhone.replace(/\D/g,''), token: customerToken() }
    try { localStorage.setItem('agenda-customer-v1:' + publicSlug, JSON.stringify(p)) } catch { setProfileError('Não foi possível salvar neste aparelho. Permita o armazenamento do navegador.'); return null }
    requestPersistentDeviceStorage()
    customerTokenRef.current=p.token;setCustomer(p); setPublicName(p.name); setPublicPhone(p.phone); setProfileError('')
    // Mensagem de boas-vindas transacional, solicitada automaticamente apenas no primeiro cadastro.
    // O servidor limita envios repetidos e exige que o WhatsApp da barbearia esteja conectado.
    if (publicSlug) void supabase.functions.invoke('customer-whatsapp-welcome', {
      body: { slug: publicSlug, phone: p.phone, consent: true },
    }).catch(() => undefined)
    return p
  }
  const forgetCustomer = () => {
    if (!window.confirm('Remover os dados deste aparelho? O histórico vinculado a ele não poderá ser recuperado sem verificação adicional.')) return
    try { localStorage.removeItem('agenda-customer-v1:' + publicSlug) } catch { return }
    customerTokenRef.current=undefined;setCustomer(null); setPublicName(''); setPublicPhone(''); setCutCustomerMemberships([]); setCutSelectedMembership('');setMembershipError(false);setMembershipLoading(true)
  }
  const [returnOpt,setReturnOpt]=useState(true),[returnToken,setReturnToken]=useState('')
  const [publicNotes, setPublicNotes] = useState('')
  const [publicSuccess, setPublicSuccess] = useState<any>(null)
  const [galleryIndex, setGalleryIndex] = useState(0)
  const [newBarberName, setNewBarberName] = useState('')
  const [newBarberCommission, setNewBarberCommission] = useState('0')
  const [newServiceName, setNewServiceName] = useState('')
  const [newServicePrice, setNewServicePrice] = useState('35')
  const [newServiceDuration, setNewServiceDuration] = useState('30')
  const [productCategories, setProductCategories] = useState<ProductCategory[]>([])
  const [products, setProducts] = useState<Product[]>([])
  const [productSales, setProductSales] = useState<ProductSale[]>([])
  const [expenses, setExpenses] = useState<ShopExpense[]>([])
  const [newCategoryName, setNewCategoryName] = useState('')
  const [newProductName, setNewProductName] = useState('')
  const [newProductCategory, setNewProductCategory] = useState('')
  const [newProductPrice, setNewProductPrice] = useState('0')
  const [newProductCost, setNewProductCost] = useState('0')
  const [newProductStock, setNewProductStock] = useState('0')
  const [newProductMinStock, setNewProductMinStock] = useState('0')
  const [saleProductId, setSaleProductId] = useState('')
  const [saleQuantity, setSaleQuantity] = useState('1')
  const [expenseDescription, setExpenseDescription] = useState('')
  const [expenseCategory, setExpenseCategory] = useState('Geral')
  const [expenseAmount, setExpenseAmount] = useState('')
  const [expenseDate, setExpenseDate] = useState(today())
  const [accountingMonth, setAccountingMonth] = useState(today().slice(0, 7))
  const [appointmentDate, setAppointmentDate] = useState(today())
  const [agendaMode, setAgendaMode] = useState<'grid' | 'history'>('grid')
  const [appointmentView, setAppointmentView] = useState<'table' | 'cards'>('table')
  const [appointmentAllDates, setAppointmentAllDates] = useState(false)
  const [appointmentQuery, setAppointmentQuery] = useState('')
  const [appointmentBarberFilter, setAppointmentBarberFilter] = useState('')
  const [appointmentStatusFilter, setAppointmentStatusFilter] = useState('')
  const [appointmentSort, setAppointmentSort] = useState<'asc' | 'desc'>('asc')
  const [completionAppointment, setCompletionAppointment] = useState<Appointment | null>(null)
  const [completionPaymentMethod, setCompletionPaymentMethod] = useState<'dinheiro' | 'credito' | 'debito' | 'pix' | 'outro'>('pix')
  const [completionDiscount, setCompletionDiscount] = useState('0')
  const [completionDiscountReason, setCompletionDiscountReason] = useState('')
  const [completionProductId, setCompletionProductId] = useState('')
  const [completionProductQuantity, setCompletionProductQuantity] = useState('1')
  const [completionItems, setCompletionItems] = useState<{ product_id: string; quantity: number }[]>([])
  const [mobileNav, setMobileNav] = useState(false)
  const [onboardingOpenToken, setOnboardingOpenToken] = useState(0)
  const [barberSection, setBarberSection] = useState<'agenda' | 'notifications'>('agenda')
  const [notificationDevice, setNotificationDevice] = useState<'iphone' | 'android'>('iphone')
  const [notificationPermission, setNotificationPermission] = useState<'default' | 'granted' | 'denied' | 'unsupported'>('default')
  const [notificationSubscribed, setNotificationSubscribed] = useState(false)
  const [notificationBusy, setNotificationBusy] = useState(false)
  const [notificationMessage, setNotificationMessage] = useState('')
  const [notificationScopeOpen, setNotificationScopeOpen] = useState(false)
  const [notificationScope, setNotificationScope] = useState<{barberId:string|null;configured:boolean}|null>(null)

  const pushSdk = useRef<any>(null)
  const pushLock = useRef(false)
  const pushUser = useRef<string | null>(null)
  const pushSigningOut = useRef(false)
  const pushAccount = !publicSlug && shop?.id ? session?.user?.id || null : null
  pushUser.current = pushSigningOut.current ? null : pushAccount
  const [pushReady, setPushReady] = useState(false)
  const [lastPushTest, setLastPushTest] = useState(0)

  const isStandaloneApp = () => window.matchMedia('(display-mode: standalone)').matches ||
    Boolean((navigator as Navigator & {standalone?:boolean}).standalone)
  const isIphoneDevice = () => /iPhone|iPad|iPod/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

  // Initialize once and only after an authenticated staff dashboard has loaded.
  // Keep the ready SDK so the permission request is made directly in the click handler.
  useEffect(() => {
    if (!pushAccount) return
    const browser = window as any
    if (!browser.__agendaPushPromise) {
      browser.__agendaPushPromise = new Promise<any>((resolve, reject) => {
        const deferred = (browser.OneSignalDeferred = browser.OneSignalDeferred || [])
        const timeout = window.setTimeout(() => reject(new Error('OneSignal indisponível')), 15000)
        deferred.push(async (os: any) => {
          try {
            await os.init({
              appId: '6f5236f9-abb1-41d6-ba45-99c7870e1d50',
              serviceWorkerPath: 'OneSignalSDKWorker.js',
              serviceWorkerParam: { scope: '/' },
              allowLocalhostAsSecureOrigin: import.meta.env.DEV,
              promptOptions: { slidedown: { prompts: [{ type: 'push', autoPrompt: false }] } },
              notifyButton: { enable: false },
            })
            resolve(os)
          } catch (error) { reject(error) }
          finally { window.clearTimeout(timeout) }
        })
      })
    }
    let alive = true
    browser.__agendaPushPromise.then((os: any) => {
      if (alive) { pushSdk.current = os; setPushReady(true) }
    }).catch(() => {
      if (alive) setNotificationMessage('Não foi possível carregar o serviço de notificações. Atualize o aplicativo e tente novamente.')
    })
    return () => { alive = false }
  }, [Boolean(pushAccount)])

  const handleSignOut = async () => {
    setBusy(true)
    // Invalidate any pending check before detaching this device from the account.
    pushSigningOut.current = true
    pushUser.current = null
    setNotificationSubscribed(false)
    if (pushSdk.current) {
      try {
        await Promise.race([pushSdk.current.logout(), new Promise((_,reject)=>setTimeout(()=>reject(new Error('Tempo limite')),5000))])
      } catch (error) { console.warn('Falha ao desvincular notificações.',error) }
    }
    const { error: signOutError } = await supabase.auth.signOut()
    if (signOutError) {
      pushSigningOut.current = false
      pushUser.current = pushAccount
      setError(friendlyError(signOutError, 'Não foi possível sair da conta. Tente novamente.'))
      setBusy(false)
      return
    }
    setSession(null)
    setShop(null)
    setBarberProfile(null)
    setMobileNav(false)
    pushSigningOut.current = false
    setBusy(false)
  }

  async function hasAgendaPush(os:any){
    const device=os.User?.PushSubscription
    if(Notification.permission!=='granted'||!device?.optedIn||!device.id||!device.token)return false
    const worker=await navigator.serviceWorker.getRegistration('/')
    return Boolean(worker?.active?.scriptURL.includes('/OneSignalSDKWorker.js') && await worker.pushManager.getSubscription())
  }

  const providerMessage = (reason?: string) => ({
    account_not_linked: 'O OneSignal ainda não reconhece este aparelho na sua conta. Toque em Ativar notificações para sincronizar novamente.',
    subscription_pending: 'A inscrição do aparelho ainda não foi concluída. Verifique as permissões e tente ativar novamente.',
    disabled_by_shop: 'As notificações deste profissional estão desativadas pela barbearia.',
    provider_unavailable: 'Não foi possível consultar o serviço de notificações agora. Tente verificar novamente.',
    test_rejected: 'O serviço recusou a notificação de teste. Sincronize o aparelho e tente novamente.',
    invalid_scope: 'O profissional selecionado não está disponível nesta barbearia. Escolha novamente.',
  } as Record<string,string>)[reason || ''] || 'Não foi possível confirmar o vínculo deste aparelho. Tente novamente.'

  type PushResult = { verified: boolean; reason?: string; testAccepted?: boolean; barber_id?:string|null; scope_configured?:boolean }
  const checkPushServer = async (os:any, action: 'status' | 'test' | 'configure' = 'status', barberId?:string|null) => {
    const { data, error } = await supabase.functions.invoke('onesignal-new-appointment', {
      body: { action, barbershop_id:shop?.id, subscription_id: os.User?.PushSubscription?.id, ...(action==='configure'?{barber_id:barberId}:{}) },
    })
    if (error) throw error
    return data as PushResult
  }

  const runPushCheck = async (action: 'status' | 'activate' | 'test', requestedBarber?:string|null) => {
    if (!pushAccount || pushUser.current !== pushAccount || pushLock.current) return
    if (!('Notification' in window) || !('serviceWorker' in navigator)) {
      setNotificationPermission('unsupported')
      return
    }
    setNotificationPermission(Notification.permission)
    if (isIphoneDevice() && !isStandaloneApp()) {
      setNotificationDevice('iphone')
      setNotificationSubscribed(false)
      setNotificationMessage('No iPhone, adicione o AgendaKopcode à Tela de Início pelo Safari e abra o ícone instalado antes de ativar.')
      return
    }
    if (Notification.permission === 'denied') {
      setNotificationSubscribed(false)
      setNotificationMessage('Libere as notificações nos ajustes do aparelho e volte para verificar.')
      return
    }
    const os = pushSdk.current
    if (!os) { setNotificationMessage('Aguarde o carregamento das notificações e tente novamente.'); return }
    const current = () => pushUser.current === pushAccount
    pushLock.current = true
    setNotificationBusy(true)
    setNotificationMessage('')
    try {
      // Request permission immediately on the user gesture (required by iOS).
      if (action === 'activate' && Notification.permission !== 'granted') await os.Notifications.requestPermission()
      if (!current()) return
      await os.login(pushAccount)
      if (!current()) return
      if (action === 'activate' && Notification.permission === 'granted') await os.User.PushSubscription.optIn()
      if (!current()) return
      if (Notification.permission !== 'granted') {
        setNotificationSubscribed(false)
        setNotificationMessage('Permita as notificações para receber novos agendamentos.')
        return
      }
      let result: PushResult = { verified: false, reason: 'subscription_pending' }
      const tries = action === 'activate' ? 8 : 1
      let relinked = false
      for (let attempt=0; attempt<tries; attempt++) {
        if (!current()) return
        if (await hasAgendaPush(os) && os.User?.externalId === pushAccount) {
          result = await checkPushServer(os, action === 'test' ? 'test' : action==='activate'&&requestedBarber!==undefined?'configure':'status', requestedBarber)
          if (!current()) return
          if (result.verified || ['disabled_by_shop','provider_unavailable','test_rejected','invalid_scope'].includes(result.reason || '')) break
          // A stale local login can look correct even when OneSignal lost the alias.
          // Explicit activation rebuilds the association once, never prompts on its own.
          if (action === 'activate' && !relinked && result.reason === 'account_not_linked') {
            relinked = true
            await os.logout()
            if (!current()) return
            await os.login(pushAccount)
            if (!current()) return
            await os.User.PushSubscription.optIn()
          }
        }
        if (attempt < tries-1) await new Promise(resolve=>setTimeout(resolve,850))
      }
      if (!current()) return
      setNotificationSubscribed(result.verified === true)
      if(result.verified && result.barber_id!==undefined) setNotificationScope({barberId:result.barber_id,configured:result.scope_configured===true})
      if (action === 'test' && result.testAccepted) {
        setLastPushTest(Date.now())
        setNotificationMessage('Teste aceito pelo OneSignal! Confira se o alerta chegou neste aparelho. Se não chegar, revise os ajustes e o modo Foco.')
      } else if (action === 'test' || !result.verified) setNotificationMessage(providerMessage(result.reason))
      else if (action === 'activate') setNotificationMessage(requestedBarber!==undefined?'Preferência salva neste aparelho. Envie uma notificação de teste para conferir a entrega.':'Aparelho confirmado no OneSignal. Envie uma notificação de teste para conferir a entrega.')
    } catch (error) {
      console.warn('Falha ao verificar notificações',error)
      if (current()) {
        setNotificationSubscribed(false)
        setNotificationMessage('Não foi possível confirmar as notificações. Verifique a conexão e tente novamente.')
      }
    } finally {
      pushLock.current = false
      setNotificationBusy(false)
      if (current()) setNotificationPermission(Notification.permission)
    }
  }

  const getPushStatus = () => { void runPushCheck('status') }
  const enablePushNotifications = () => {
    if(barberProfile) void runPushCheck('activate')
    else setNotificationScopeOpen(true)
  }
  const sendPushTest = () => {
    if (Date.now()-lastPushTest<120000) { setNotificationMessage('Aguarde dois minutos para enviar outro teste.'); return }
    void runPushCheck('test')
  }

  useEffect(() => {
    setNotificationSubscribed(false)
    setNotificationScope(null)
    setNotificationScopeOpen(false)
    if (!pushAccount) return
    setNotificationDevice(isIphoneDevice() ? 'iphone' : 'android')
    if (!('Notification' in window) || !('serviceWorker' in navigator)) { setNotificationPermission('unsupported'); return }
    setNotificationPermission(Notification.permission)
    if (!pushReady) return
    getPushStatus()
    const onVisibility = () => { if (!document.hidden) getPushStatus() }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [pushAccount, pushReady])

  useEffect(() => {
    if (publicSlug) {
      void loadPublicShop(publicSlug)
      return
    }
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setAuthReady(true)
    }).catch(() => setAuthReady(true))
    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession)
      setAuthReady(true)
    })
    return () => listener.subscription.unsubscribe()
  }, [publicSlug])

  const loadPublicShop = async (slug: string) => {
    setBusy(true)
    setError('')
    const { data, error: queryError } = await supabase.rpc('get_public_shop', { p_slug: slug })
    if (queryError) setError('Não foi possível carregar a agenda. Confirme se a migração SQL de agendamento público já foi executada.')
    else if (!data) setError('Esta barbearia não foi encontrada ou está temporariamente indisponível.')
    else {
      setPublicShop(data as PublicShop)
      const { data: hoursData, error: hoursError } = await supabase.rpc('get_public_opening_hours', { p_slug: slug })
      if (hoursError) console.warn('Não foi possível carregar horários de atendimento:', hoursError)
      setPublicHours(normalizedOpeningHours(hoursData))
      const { data: catalog } = await supabase.rpc('get_public_products', { p_slug: slug })
      setPublicProducts((catalog || []) as PublicProduct[])
      const {data: cutCatalog} = await supabase.rpc('cut_subscription_public_plans',{p_slug:slug})
      setCutPublicPlans((cutCatalog || []) as CutPlan[])
      const params=new URLSearchParams(window.location.search)
      const service=params.get('service'),barber=params.get('barber'),day=params.get('date'),time=params.get('time')
      const validLink=Boolean(day&&/^\d{4}-\d{2}-\d{2}$/.test(day)&&day>=today()&&!Number.isNaN(new Date(day+'T12:00:00-03:00').getTime())&&time&&/^([01]\d|2[0-3]):(00|30)$/.test(time)&&data.services?.some((s:Service)=>s.id===service)&&data.barbers?.some((b:Barber)=>b.id===barber))
      if (data.services?.length) setPublicService(validLink?service!:data.services[0].id)
      if (data.barbers?.length) setPublicBarber(validLink?barber!:data.barbers[0].id)
      if(validLink){setPublicDate(day!);setPublicTime(time!)}
    }
    setBusy(false)
  }
  const loadCutMemberships = async (slug:string,token:string) => {
    if(customerTokenRef.current!==token)return
    setMembershipLoading(true)
    try{
      const {data,error:e}=await supabase.rpc('cut_subscription_customer_status',{p_slug:slug,p_token:token})
      if(customerTokenRef.current!==token)return
      setMembershipError(Boolean(e));if(!e)setCutCustomerMemberships((data||[]) as CutMembership[])
    }catch{if(customerTokenRef.current===token)setMembershipError(true)}
    finally{if(customerTokenRef.current===token)setMembershipLoading(false)}
  }
  useEffect(()=>{if(publicSlug&&customer?.token) void loadCutMemberships(publicSlug,customer.token)},[publicSlug,customer?.token])
  const requestCutMembership = async (planId:string) => {
    if(!customer||!publicSlug)return
    setCutPublicBusy(true);setCutPublicMessage('')
    const {error:e}=await supabase.rpc('cut_subscription_request',{p_slug:publicSlug,p_plan:planId,p_name:customer.name,p_phone:customer.phone,p_token:customer.token,p_method:cutRequestMethod})
    if(e)setCutPublicMessage(e.message)
    else {setCutPublicMessage('Solicitação enviada! Faça o pagamento presencialmente na barbearia. O profissional ativará o plano após receber.');await loadCutMemberships(publicSlug,customer.token)}
    setCutPublicBusy(false)
  }
  const loadCutStaff=async (shopId:string) => {
    const {data,error:e}=await supabase.rpc('cut_subscription_staff_list',{p_shop:shopId})
    if(!e){setCutPlans((data?.plans||[]) as CutPlan[]);setCutMembers((data?.subscriptions||[]) as CutMembership[])}
  }
  const createCutPlan=async (event:FormEvent) => {
    event.preventDefault();if(!shop||cutBusy)return
    if(!cutPlanService||!services.some(s=>s.id===cutPlanService&&s.active)){setCutMessage('Selecione o serviço de corte que o plano vai incluir.');return}
    setCutBusy(true);setCutMessage('')
    const {data:createdPlan,error:e}=await supabase.rpc('cut_subscription_save_plan',{p_shop:shop.id,p_id:null,p_name:cutPlanName,p_description:cutPlanDescription,p_price:Number(cutPlanPrice),p_cuts:Number(cutPlanLimit),p_active:true})
    if(e)setCutMessage(e.message)
    else {const {error:serviceError}=await supabase.rpc('cut_subscription_set_service',{p_shop:shop.id,p_plan:createdPlan,p_service:cutPlanService});if(serviceError)setCutMessage('Plano criado, mas falta vincular o serviço: '+serviceError.message);else setCutMessage('Plano de cortes criado. Ele já aparece para os clientes.');await loadCutStaff(shop.id)}
    setCutBusy(false)
  }
  const toggleCutPlan=async (plan:CutPlan) => {
    if(!shop||cutBusy)return
    setCutBusy(true);setCutMessage('')
    const {error:e}=await supabase.rpc('cut_subscription_save_plan',{p_shop:shop.id,p_id:plan.id,p_name:plan.name,p_description:plan.description||'',p_price:Number(plan.price),p_cuts:Number(plan.cuts_per_month),p_active:!plan.active})
    if(e)setCutMessage(e.message);else await loadCutStaff(shop.id)
    setCutBusy(false)
  }
  const updateCutMembership=async (id:string,action:'activate'|'cancel')=>{
    if(!shop||cutBusy||!window.confirm(action==='activate'?'Confirmar que recebeu o pagamento e ativar esta assinatura por 30 dias?':'Cancelar esta assinatura?'))return
    setCutBusy(true);setCutMessage('')
    const {error:e}=await supabase.rpc('cut_subscription_confirm',{p_id:id,p_action:action})
    if(e)setCutMessage(e.message);else {setCutMessage(action==='activate'?'Pagamento confirmado! Assinatura ativa e contabilizada.':'Assinatura cancelada.');await loadCutStaff(shop.id)}
    setCutBusy(false)
  }

  const loadDashboard = useCallback(async (userId: string) => {
    const loadedHoursVersion = hoursVersion.current
    setBusy(true)
    setError('')
    const { data: owned, error: ownedError } = await supabase
      .from('barbershops').select('id,name,slug,phone,instagram_url,timezone,description,address,logo_url,cover_url,theme_color,public_theme,opening_hours').eq('owner_id', userId).order('created_at', { ascending: false }).limit(1).maybeSingle()
    if (ownedError) {
      setError(friendlyError(ownedError, 'Não foi possível carregar sua barbearia. Atualize a página e tente novamente.'))
      setBusy(false)
      return
    }
    if (!owned) {
      const { data: assignedBarber, error: barberError } = await supabase
        .from('barbers')
        .select('id,name,active,photo_url,commission_percent,user_id,barbershop_id')
        .eq('user_id', userId)
        .eq('active', true)
        .maybeSingle()
      if (barberError || !assignedBarber) {
        setShop(null)
        setBarberProfile(null)
        setBusy(false)
        if (barberError) setError(friendlyError(barberError, 'Não foi possível carregar seu perfil. Entre novamente.'))
        return
      }
      const { data: assignedShop, error: assignedShopError } = await supabase
        .from('barbershops')
        .select('id,name,slug,phone,instagram_url,timezone,description,address,logo_url,cover_url,theme_color,public_theme,opening_hours')
        .eq('id', assignedBarber.barbershop_id)
        .maybeSingle()
      if (assignedShopError || !assignedShop) {
        setShop(null)
        setBarberProfile(null)
        setBusy(false)
        setError(friendlyError(assignedShopError, 'Barbearia vinculada não encontrada.'))
        return
      }
      const [{ data: ownAppointments, error: ownAppointmentsError }, { data: ownServices, error: ownServicesError }] = await Promise.all([
        supabase.from('appointments')
          .select('id,client_name,client_phone,starts_at,ends_at,status,barber_id,service_id,notes,price_at_booking,payment_method,discount_amount,discount_reason')
          .eq('barbershop_id', assignedBarber.barbershop_id)
          .eq('barber_id', assignedBarber.id)
          .order('starts_at', { ascending: false }).limit(1000),
        supabase.from('services')
          .select('id,name,description,price,duration_minutes,active,photo_url')
          .eq('barbershop_id', assignedBarber.barbershop_id)
      ])
      const { data: existingCustomers } = await supabase.rpc('get_staff_appointment_customers')
      setBookingCustomers((existingCustomers || []) as {id:string;full_name:string;phone:string}[])
      setBarberProfile(assignedBarber as Barber)
      setShop(assignedShop as Shop)
      setBarbers([assignedBarber as Barber])
      setServices((ownServices || []) as Service[])
      setAppointments((ownAppointments || []) as Appointment[])
      if (ownAppointmentsError || ownServicesError) setError(friendlyError(ownAppointmentsError || ownServicesError, 'Não foi possível carregar seus dados.'))
      void loadCutStaff(assignedBarber.barbershop_id)
      setBusy(false)
      return
    }
    setBarberProfile(null)
    const { data: existingCustomers } = await supabase.rpc('get_staff_appointment_customers')
    setBookingCustomers((existingCustomers || []) as {id:string;full_name:string;phone:string}[])
    setShop(current => current && current.id === owned.id && loadedHoursVersion !== hoursVersion.current ? {...owned, opening_hours: current.opening_hours} as Shop : owned as Shop)
    void loadCutStaff(owned.id)
    setShopNameInput(owned.name)
    setShopPhoneInput(owned.phone || '')
    setShopInstagramInput(owned.instagram_url||'')
    setShopSlugInput(owned.slug)
    setShopDescriptionInput(owned.description || '')
    setShopAddressInput(owned.address || '')
    setShopLogoUrlInput(owned.logo_url || '')
    setShopCoverUrlInput(owned.cover_url || '')
    setShopThemeInput(owned.theme_color || '#d9b77b')
    setShopPublicThemeInput(normalizePublicTheme(owned.public_theme))
    if (hoursShopId.current !== owned.id) { hoursShopId.current = owned.id; hoursEditing.current = false; setHoursMessage(''); setShopHoursInput(normalizedOpeningHours(owned.opening_hours)) }
    else if (!hoursEditing.current && loadedHoursVersion === hoursVersion.current) setShopHoursInput(normalizedOpeningHours(owned.opening_hours))
    const [b, s, a] = await Promise.all([
      supabase.from('barbers').select('id,name,active,photo_url,commission_percent,user_id,notifications_enabled').eq('barbershop_id', owned.id).order('name'),
      supabase.from('services').select('id,name,description,price,duration_minutes,active,photo_url').eq('barbershop_id', owned.id).order('name'),
      supabase.from('appointments').select('id,client_name,client_phone,starts_at,ends_at,status,barber_id,service_id,notes,price_at_booking,payment_method,discount_amount,discount_reason').eq('barbershop_id', owned.id).order('starts_at', { ascending: true }).limit(1000),
    ])
    const [categoriesResult, productsResult, salesResult, expensesResult] = await Promise.all([
      supabase.from('product_categories').select('id,name').eq('barbershop_id', owned.id).order('name'),
      supabase.from('products').select('id,name,category_id,price,cost_price,stock_quantity,min_stock,active').eq('barbershop_id', owned.id).order('name'),
      supabase.from('product_sales').select('id,product_name,quantity,unit_price,cost_at_sale,total,created_at').eq('barbershop_id', owned.id).order('created_at', { ascending: false }).limit(1000),
      supabase.from('shop_expenses').select('id,description,category,amount,expense_date').eq('barbershop_id', owned.id).order('expense_date', { ascending: false }).limit(1000),
    ])
    if (b.error || s.error || a.error || categoriesResult.error || productsResult.error || salesResult.error || expensesResult.error) setError(friendlyError(b.error || s.error || a.error || categoriesResult.error || productsResult.error || salesResult.error || expensesResult.error, 'Não foi possível carregar os dados.'))
    setBarbers((b.data || []) as Barber[])
    setServices((s.data || []) as Service[])
    setAppointments((a.data || []) as Appointment[])
    setProductCategories((categoriesResult.data || []) as ProductCategory[])
    setProducts((productsResult.data || []) as Product[])
    setProductSales((salesResult.data || []) as ProductSale[])
    setExpenses((expensesResult.data || []) as ShopExpense[])
    const [crm, plan, usage] = await Promise.all([
      supabase.from('crm_customers').select('id,full_name,phone,notes,preferred_services,total_visits,no_show_count,loyalty_points,last_visit_at').eq('barbershop_id', owned.id).order('last_visit_at', { ascending: false, nullsFirst: false }),
      supabase.from('shop_subscriptions').select('plan_code,status,trial_ends_at,current_period_end').eq('barbershop_id', owned.id).maybeSingle(),
      supabase.from('shop_plan_usage').select('identity_changes').eq('barbershop_id', owned.id).eq('usage_month', today().slice(0,7)+'-01').maybeSingle(),
    ])
    setCrmCustomers((crm.data || []) as CrmCustomer[])
    setShopPlan((plan.data || null) as ShopPlan | null)
    setMonthlyIdentityChanges(Number(usage.data?.identity_changes || 0))
    setBusy(false)
  }, [])

  useEffect(() => {
    if (session?.user?.id && !publicSlug) {
      setAuthShopName(session.user.user_metadata?.shop_name || '')
      if (session.user.user_metadata?.shop_name && !shopNameInput) setShopNameInput(session.user.user_metadata.shop_name)
      void loadDashboard(session.user.id)
    }
  }, [session?.user?.id, publicSlug, loadDashboard])

  const refreshDashboard = async () => {
    if (session?.user?.id) await loadDashboard(session.user.id)
  }

  // Atualiza o painel quando um agendamento é criado ou alterado no banco.
  useEffect(() => {
    const userId = session?.user?.id
    const shopId = shop?.id
    if (!shopId || !userId || publicSlug) return

    const channel = supabase
      .channel('agenda-appointments-' + shopId)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'appointments', filter: 'barbershop_id=eq.' + shopId }, () => { void loadDashboard(userId) })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'products', filter: 'barbershop_id=eq.' + shopId }, () => { void loadDashboard(userId) })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'product_categories', filter: 'barbershop_id=eq.' + shopId }, () => { void loadDashboard(userId) })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'product_sales', filter: 'barbershop_id=eq.' + shopId }, () => { void loadDashboard(userId) })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'shop_expenses', filter: 'barbershop_id=eq.' + shopId }, () => { void loadDashboard(userId) })
      .subscribe()

    return () => { void supabase.removeChannel(channel) }
  }, [shop?.id, session?.user?.id, publicSlug, loadDashboard])

  const doAuth = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true); setError(''); setNotice('')
    try {
      if (authMode === 'signup') {
        if (authPassword.length < 8) throw new Error('Use uma senha com pelo menos 8 caracteres.')
        if (authShopName.trim().length < 2) throw new Error('Informe o nome da barbearia.')
        const { data, error: authError } = await supabase.auth.signUp({
          email: authEmail.trim(), password: authPassword,
          options: { data: { full_name: authName.trim(), shop_name: authShopName.trim() } },
        })
        if (authError) throw authError
        if (data.session && data.user) {
          // Antes de criar a barbearia, verifica se algum fluxo/trigger já criou uma para esta conta.
          const { data: existingShop, error: existingShopError } = await supabase
            .from('barbershops')
            .select('id')
            .eq('owner_id', data.user.id)
            .limit(1)
            .maybeSingle()

          if (existingShopError) throw existingShopError

          if (!existingShop) {
            const { error: shopError } = await supabase.from('barbershops').insert({
              owner_id: data.user.id,
              name: authShopName.trim(),
              slug: slugify(authShopName) + '-' + data.user.id.slice(0, 5),
            })
            if (shopError) throw shopError
          }

          await loadDashboard(data.user.id)
          setTab('plan'); setNotice('Conta criada! Você tem 14 dias grátis no plano Inicial.')
        } else {
          setNotice('Conta criada. Confira seu e-mail para confirmar o cadastro; depois entre com sua senha. Se a confirmação estiver desativada no Supabase, você entrará automaticamente.')
        }
      } else {
        const { error: authError } = await supabase.auth.signInWithPassword({ email: authEmail.trim(), password: authPassword })
        if (authError) throw authError
        try { localStorage.setItem('agenda-staff-email', authEmail.trim()) } catch { /* sessão continua válida */ }
        requestPersistentDeviceStorage()
        setAuthPassword('')
        setNotice('Login realizado.')
      }
    } catch (e) { setError(messageOf(e)) }
    finally { setBusy(false) }
  }

  const requestOwnPasswordReset=async()=>{
    if(!authEmail.trim()){setError('Informe seu e-mail acima para receber o link de recuperação.');return}
    setResetRequestBusy(true);setError('');setNotice('')
    const {error:resetError}=await supabase.auth.resetPasswordForEmail(authEmail.trim(),{redirectTo:window.location.origin+'/recuperar-senha'})
    if(resetError)setError('Não foi possível solicitar a recuperação: '+resetError.message)
    else setNotice('Se o e-mail estiver cadastrado, você receberá um link para criar uma nova senha. Confira também a caixa de spam.')
    setResetRequestBusy(false)
  }

  const createShop = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!session?.user?.id) return
    setBusy(true); setError('')

    // Impede que a tela de configuração crie outra barbearia para a mesma conta.
    const { data: existingShop, error: existingShopError } = await supabase
      .from('barbershops')
      .select('id')
      .eq('owner_id', session.user.id)
      .limit(1)
      .maybeSingle()

    if (existingShopError) {
      setError(friendlyError(existingShopError))
      setBusy(false)
      return
    }

    if (existingShop) {
      await loadDashboard(session.user.id)
      setNotice('Sua conta já possui uma barbearia. Carregamos o cadastro existente.')
      setBusy(false)
      return
    }

    const finalShopName = (shopNameInput || authShopName).trim()
    const slug = slugify(shopSlugInput || finalShopName)
    if (!finalShopName) { setError('Informe o nome da barbearia.'); setBusy(false); return }
    if (!slug) { setError('Informe um endereço válido para a barbearia.'); setBusy(false); return }
    const { error: createError } = await supabase.from('barbershops').insert({
      owner_id: session.user.id, name: finalShopName, slug,
      phone: shopPhoneInput.trim() || null, timezone: 'America/Sao_Paulo',
    })
    if (createError) setError(createError.code === '23505' ? 'Esse endereço já está sendo usado. Tente acrescentar seu bairro ou cidade.' : friendlyError(createError))
    else { setNotice('Barbearia criada! Você tem 14 dias grátis no plano Inicial.'); setTab('plan'); await refreshDashboard() }
    setBusy(false)
  }

  const uploadImage = async (file: File, category: string) => {
    if (!shop) throw new Error('Crie sua barbearia antes de enviar imagens.')
    if (!file.type.startsWith('image/')) throw new Error('Escolha um arquivo de imagem.')
    if (file.size > 8 * 1024 * 1024) throw new Error('A imagem deve ter no máximo 8 MB.')
    const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg'
    const path = shop.id + '/' + category + '-' + Date.now() + '-' + Math.random().toString(36).slice(2) + '.' + ext
    const { error: uploadError } = await supabase.storage.from('agenda-photos').upload(path, file, { upsert: false, contentType: file.type })
    if (uploadError) throw uploadError
    const { data } = supabase.storage.from('agenda-photos').getPublicUrl(path)
    return data.publicUrl
  }

  const currentPlanCode = shopPlan && (shopPlan.status === 'active' || (shopPlan.status === 'trialing' && !!shopPlan.trial_ends_at && new Date(shopPlan.trial_ends_at).getTime() > Date.now())) ? shopPlan.plan_code : 'inicio'
  const currentPlanLimit = planLimits[currentPlanCode]
  const planEndDate = shopPlan?.status === 'trialing' ? shopPlan.trial_ends_at : shopPlan?.current_period_end
  const planDaysRemaining = planEndDate ? Math.max(0, Math.ceil((new Date(planEndDate).getTime()-Date.now())/86400000)) : null
  const isPaidPlan = currentPlanCode !== 'inicio'
  const showUpgradeOffer = (feature: string, detail: string, requiredPlan: 'premium' | 'definitivo' = 'premium') => setUpgradeOffer({ feature, detail, requiredPlan })

  const handleShopImage = async (file: File | undefined, kind: 'logo' | 'cover') => {
    if (!file) return
    if (monthlyIdentityChanges >= currentPlanLimit.identityChanges) { showUpgradeOffer('Alterações de identidade visual', `Você utilizou ${monthlyIdentityChanges} de ${currentPlanLimit.identityChanges} alterações neste mês.`, 'premium'); return }
    setBusy(true); setError(''); setNotice('')
    try {
      const url = await uploadImage(file, kind)
      if (kind === 'logo') setShopLogoUrlInput(url)
      else setShopCoverUrlInput(url)
      setNotice('Imagem enviada. Clique em salvar configurações para publicar as alterações.')
    } catch (e) { setError(messageOf(e)) }
    finally { setBusy(false) }
  }

  const updateProfilePhoto = async (table: 'barbers' | 'services', item: Barber | Service, file: File | undefined) => {
    if (!shop || !file) return
    setBusy(true); setError(''); setNotice('')
    try {
      const category = (table === 'barbers' ? 'barber-' : 'service-') + item.id
      const url = await uploadImage(file, category)
      const { error: updateError } = await supabase.from(table).update({ photo_url: url }).eq('id', item.id).eq('barbershop_id', shop.id)
      if (updateError) throw updateError
      setNotice('Foto atualizada.')
      await refreshDashboard()
    } catch (e) { setError(messageOf(e)) }
    finally { setBusy(false) }
  }

  const saveShop = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!shop) return
    const instagram=normalizeInstagram(shopInstagramInput)
    if(shopInstagramInput.trim()&&!instagram){setError('Informe um @usuário ou link válido do perfil do Instagram.');return}
    if(shopPhoneInput.trim()!== (shop.phone||'')&&shopPhoneInput.trim()&&!shopNumber(shopPhoneInput)){setError('Informe um número de WhatsApp válido com DDD.');return}
    const pendingIdentityChanges = Number(shopNameInput.trim() !== shop.name) + Number(shopLogoUrlInput !== (shop.logo_url || '')) + Number(shopCoverUrlInput !== (shop.cover_url || ''))
    if (pendingIdentityChanges > 0 && monthlyIdentityChanges + pendingIdentityChanges > currentPlanLimit.identityChanges) { showUpgradeOffer('Alterar nome ou fotos da barbearia', `Esta atualização usaria ${pendingIdentityChanges} alteração(ões). Você já utilizou ${monthlyIdentityChanges} de ${currentPlanLimit.identityChanges} neste mês.`, 'premium'); return }
    setBusy(true); setError('')
    const { data: savedShop, error: saveError } = await supabase.from('barbershops').update({
      name: shopNameInput.trim(), slug: slugify(shopSlugInput), phone: shopPhoneInput.trim() || null, instagram_url:instagram,
      description: shopDescriptionInput.trim() || null, address: shopAddressInput.trim() || null,
      logo_url: shopLogoUrlInput || null, cover_url: shopCoverUrlInput || null, theme_color: shopThemeInput || '#d9b77b', public_theme: shopPublicThemeInput,
    }).eq('id', shop.id).select('id,public_theme,instagram_url,phone').single()
    if (saveError) setError(saveError.code === '23505' ? 'Esse link já está sendo usado por outra barbearia.' : friendlyError(saveError))
    else if(savedShop?.instagram_url!==instagram||savedShop?.phone!==(shopPhoneInput.trim()||null))setError('Não foi possível confirmar os contatos salvos. Tente novamente.')
    else if (savedShop?.public_theme !== shopPublicThemeInput) setError('Não foi possível confirmar o tema salvo. Tente novamente.')
    else { setNotice('Configurações salvas.'); await refreshDashboard() }
    setBusy(false)
  }

  const saveHours = async (event: FormEvent) => {
    event.preventDefault()
    if (!shop || hoursSaving) return
    const validTime = (v?: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(v || '')
    const payload = normalizedOpeningHours(shopHoursInput)
    for (const [key, day] of Object.entries(payload)) {
      if (!day.enabled) continue
      if (!validTime(day.start) || !validTime(day.end) || day.start >= day.end) { setHoursMessage(weekDays[Number(key)] + ': informe abertura e fechamento válidos.'); return }
      if (day.breakEnabled && (!validTime(day.breakStart) || !validTime(day.breakEnd) || !(day.start < day.breakStart! && day.breakStart! < day.breakEnd! && day.breakEnd! < day.end))) { setHoursMessage(weekDays[Number(key)] + ': a pausa precisa estar dentro do expediente ('+day.start+' – '+day.end+'). Ajuste a pausa ou desative-a neste dia.'); return }
    }
    setHoursSaving(true); setHoursMessage('')
    const shopId = shop.id
    try {
      const { data, error: saveError } = await supabase.from('barbershops').update({ opening_hours: payload }).eq('id', shopId).select('opening_hours').single()
      if (saveError) { setHoursMessage(friendlyError(saveError) + ' (' + (saveError.code || 'erro de gravação') + ')'); return }
      const saved = normalizedOpeningHours(data.opening_hours)
      if (JSON.stringify(saved) !== JSON.stringify(payload)) { setHoursMessage('O banco retornou horários diferentes. Confira e tente salvar novamente.'); return }
      if (hoursShopId.current !== shopId) return
      hoursVersion.current += 1
      hoursEditing.current = false
      setShop(current => current?.id === shopId ? {...current, opening_hours: saved} : current)
      setShopHoursInput(saved)
      setHoursMessage('Horários salvos e confirmados no banco de dados.')
    } catch (error) { setHoursMessage(friendlyError(error)) }
    finally { setHoursSaving(false) }
  }

  const addBarber = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!shop || !newBarberName.trim()) return
    if (barbers.filter(b=>b.active).length >= currentPlanLimit.barbers) { showUpgradeOffer('Adicionar mais profissionais', `O plano ${planNames[currentPlanCode]} permite até ${currentPlanLimit.barbers} profissionais ativos.`, currentPlanCode==='inicio'?'premium':'definitivo'); return }
    setBusy(true); setError('')
    const { error: e } = await supabase.from('barbers').insert({ barbershop_id: shop.id, name: newBarberName.trim(), active: true, commission_percent: Number(newBarberCommission) })
    if (e) setError(friendlyError(e))
    else { setNewBarberName(''); setNewBarberCommission('0'); setNotice('Profissional cadastrado.'); await refreshDashboard() }
    setBusy(false)
  }

  const createBarberAccess = async (event: FormEvent, barber: Barber) => {
    event.preventDefault()
    if (!barberEmail.trim() || barberPassword.length < 8) {
      setError('Informe um e-mail válido e uma senha com pelo menos 8 caracteres.')
      return
    }
    setBusy(true); setError(''); setNotice(''); setBarberLoginLink('')
    const { data, error: invokeError } = await supabase.functions.invoke('create-barber-user', {
      body: { barber_id: barber.id, email: barberEmail.trim(), password: barberPassword },
    })
    let functionErrorMessage = data?.error as string | undefined
    if (invokeError && !functionErrorMessage) {
      try {
        const response = (invokeError as any).context
        const payload = response?.clone ? await response.clone().json() : null
        functionErrorMessage = payload?.error
      } catch {
        // Mantém a mensagem amigável padrão quando a resposta não contém JSON.
      }
    }
    if (invokeError || data?.error) {
      setError(friendlyError({ message: functionErrorMessage || invokeError?.message }, 'Não foi possível criar o acesso. Tente novamente em instantes.'))
    } else {
      const link = data?.login_url || window.location.origin + '/barber'
      setBarberLoginLink(link)
      setBarberEmail('')
      setBarberPassword('')
      setNotice('Acesso criado para ' + barber.name + '. Envie o link e as credenciais ao profissional.')
      await refreshDashboard()
    }
    setBusy(false)
  }

  const addService = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!shop || !newServiceName.trim()) return
    setBusy(true); setError('')
    const { error: e } = await supabase.from('services').insert({
      barbershop_id: shop.id, name: newServiceName.trim(),
      price: Number(newServicePrice), duration_minutes: Number(newServiceDuration), active: true,
    })
    if (e) setError(friendlyError(e))
    else { setNewServiceName(''); setNotice('Serviço cadastrado.'); await refreshDashboard() }
    setBusy(false)
  }

  const addCategory = async (event: FormEvent) => {
    event.preventDefault()
    if (!shop || !newCategoryName.trim()) return
    setBusy(true); setError('')
    const { error: e } = await supabase.from('product_categories').insert({ barbershop_id: shop.id, name: newCategoryName.trim() })
    if (e) setError(e.code === '23505' ? 'Esta categoria já existe.' : friendlyError(e))
    else { setNewCategoryName(''); setNotice('Categoria criada.'); await refreshDashboard() }
    setBusy(false)
  }

  const addProduct = async (event: FormEvent) => {
    event.preventDefault()
    if (!shop || !newProductName.trim()) return
    setBusy(true); setError('')
    const { error: e } = await supabase.from('products').insert({
      barbershop_id: shop.id, name: newProductName.trim(), category_id: newProductCategory || null,
      price: Number(newProductPrice), cost_price: Number(newProductCost), stock_quantity: Number(newProductStock), min_stock: Number(newProductMinStock), active: true,
    })
    if (e) setError(friendlyError(e))
    else { setNewProductName(''); setNewProductPrice('0'); setNewProductCost('0'); setNewProductStock('0'); setNewProductMinStock('0'); setNotice('Produto cadastrado.'); await refreshDashboard() }
    setBusy(false)
  }

  const registerSale = async (event: FormEvent) => {
    event.preventDefault()
    if (!shop || !saleProductId) return
    setBusy(true); setError('')
    const product = products.find(p => p.id === saleProductId)
    if (!product) { setError('Selecione um produto válido.'); setBusy(false); return }
    const { error: e } = await supabase.from('product_sales').insert({
      barbershop_id: shop.id, product_id: product.id, product_name: product.name,
      quantity: Number(saleQuantity), unit_price: product.price, sold_by: session?.user?.id || null,
    })
    if (e) setError(friendlyError(e))
    else { setNotice('Venda registrada e estoque atualizado.'); setSaleQuantity('1'); await refreshDashboard() }
    setBusy(false)
  }

  const addExpense = async (event: FormEvent) => {
    event.preventDefault()
    if (!shop || !expenseDescription.trim() || Number(expenseAmount) <= 0) return
    if (!isPaidPlan) { showUpgradeOffer('Controle financeiro completo', 'O plano Início acompanha faturamento. Despesas, custos e lucro estão disponíveis a partir do Intermediário.'); return }
    setBusy(true); setError('')
    const { error: e } = await supabase.from('shop_expenses').insert({
      barbershop_id: shop.id, description: expenseDescription.trim(), category: expenseCategory,
      amount: Number(expenseAmount), expense_date: expenseDate,
    })
    if (e) setError(friendlyError(e))
    else { setExpenseDescription(''); setExpenseAmount(''); setNotice('Despesa registrada.'); await refreshDashboard() }
    setBusy(false)
  }

  const saveProductStock = async (product: Product, value: string) => {
    if (!shop) return
    const quantity = Number(value)
    if (!Number.isInteger(quantity) || quantity < 0) { setError('Informe uma quantidade inteira igual ou maior que zero.'); return }
    const { error: e } = await supabase.from('products').update({ stock_quantity: quantity }).eq('id', product.id).eq('barbershop_id', shop.id)
    if (e) setError(friendlyError(e))
    else { setNotice('Estoque de ' + product.name + ' atualizado.'); await refreshDashboard() }
  }

  const saveCommission = async (barber: Barber, value: string) => {
    if (!shop) return
    const percent = Number(value)
    if (!Number.isFinite(percent) || percent < 0 || percent > 100) { setError('A comissão deve ficar entre 0% e 100%.'); return }
    const { error: e } = await supabase.from('barbers').update({ commission_percent: percent }).eq('id', barber.id).eq('barbershop_id', shop.id)
    if (e) setError(friendlyError(e))
    else { setNotice('Comissão de ' + barber.name + ' atualizada.'); await refreshDashboard() }
  }

  const toggleActive = async (table: 'barbers' | 'services', item: Barber | Service) => {
    const { error: e } = await supabase.from(table).update({ active: !item.active }).eq('id', item.id).eq('barbershop_id', shop?.id)
    if (e) setError(friendlyError(e))
    else await refreshDashboard()
  }

  const openAdminAppointment = (slot?: { barberId: string; time: string; serviceId: string }) => {
    const activeBarbers = barbers.filter(barber => barber.active)
    const activeServices = services.filter(service => service.active)
    setAdminCutMembership('')
    setAdminAppointmentBarber(slot?.barberId || activeBarbers[0]?.id || '')
    setAdminAppointmentService(slot?.serviceId || activeServices[0]?.id || '')
    setAdminSelectedCustomer('')
    setAdminAppointmentName('')
    setAdminAppointmentPhone('')
    setAdminAppointmentDate(appointmentDate >= today() ? appointmentDate : today())
    setAdminAppointmentTime(slot?.time || '')
    setAdminAppointmentNotes('')
    setAdminAppointmentError('')
    setAdminAppointmentOpen(true)
  }

  const saveAdminAppointment = async (event: FormEvent) => {
    event.preventDefault()
    if (!shop || adminAppointmentBusy) return
    const service = services.find(item => item.id === adminAppointmentService && item.active)
    if (!service || !barbers.some(item => item.id === adminAppointmentBarber && item.active)) {
      setAdminAppointmentError('Selecione um profissional e um serviço ativos.'); return
    }
    if (adminAppointmentName.trim().length < 2 || adminAppointmentName.trim().length > 100) {
      setAdminAppointmentError('Informe o nome do cliente.'); return
    }
    if (adminAppointmentPhone.trim() && !/^([0-9]{10,11})$/.test(adminAppointmentPhone.replace(/\D/g,''))) {
      setAdminAppointmentError('Se informar o WhatsApp, use um número válido com DDD.'); return
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(adminAppointmentDate) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(adminAppointmentTime)) {
      setAdminAppointmentError('Selecione data e horário válidos.'); return
    }
    if (!isWithinOpeningHours(normalizedOpeningHours(shop.opening_hours), adminAppointmentDate, adminAppointmentTime, service.duration_minutes)) {
      setAdminAppointmentError('Esse horário está fora do expediente da barbearia.'); return
    }
    const start = new Date(adminAppointmentDate + 'T' + adminAppointmentTime + ':00-03:00')
    if (Number.isNaN(start.getTime()) || start.getTime() <= Date.now()) {
      setAdminAppointmentError('Escolha um horário futuro.'); return
    }
    const finish = start.getTime() + service.duration_minutes * 60000
    const relevantAppointments = adminAppointmentDate === appointmentDate && !dailyAgenda.loading && !dailyAgenda.error ? dailyAgenda.rows : appointments
    const conflicting = relevantAppointments.some(item => item.barber_id === adminAppointmentBarber
      && item.status !== 'cancelled' && start.getTime() < new Date(item.ends_at).getTime()
      && finish > new Date(item.starts_at).getTime())
    if (conflicting) { setAdminAppointmentError('Esse profissional já possui um atendimento neste horário.'); return }
    setAdminAppointmentBusy(true)
    setAdminAppointmentError('')
    try {
      const { error: rpcError } = adminCutMembership
        ? await supabase.rpc('cut_subscription_staff_book',{p_subscription:adminCutMembership,p_barber:adminAppointmentBarber,p_starts_at:start.toISOString(),p_notes:adminAppointmentNotes.trim()||null})
        : await supabase.rpc('owner_create_appointment', {
          p_barber_id: adminAppointmentBarber,
          p_service_id: adminAppointmentService,
          p_starts_at: start.toISOString(),
          p_client_name: adminAppointmentName.trim(),
          p_client_phone: adminAppointmentPhone.replace(/\D/g,''),
          p_notes: adminAppointmentNotes.trim() || null
        })
      if (rpcError) throw rpcError
      setAdminAppointmentOpen(false)
      setAppointmentDate(adminAppointmentDate)
      dailyAgenda.reload()
      await refreshDashboard()
      setNotice('Agendamento presencial cadastrado e confirmado!')
    } catch (error) {
      setAdminAppointmentError((error as {message?: string})?.message || 'Não foi possível criar o agendamento. Tente novamente.')
    } finally {
      setAdminAppointmentBusy(false)
    }
  }

  const openBarberAppointment = (appointment: Appointment | null = null, slot?: {time: string; serviceId: string}) => {
    if (!barberProfile) return
    setBarberSelectedCustomer('')
    setBarberCutMembership('')
    setBarberAppointmentEditing(appointment)
    setBarberAppointmentName(appointment?.client_name || '')
    setBarberAppointmentPhone(appointment?.client_phone || '')
    setBarberAppointmentDate(appointment ? localDate(new Date(appointment.starts_at)) : slot ? appointmentDate : today())
    setBarberAppointmentTime(appointment ? formatTime(appointment.starts_at) : slot?.time || '09:00')
    setBarberAppointmentService(appointment?.service_id || slot?.serviceId || services.find(service => service.active)?.id || '')
    setBarberAppointmentStatus(appointment?.status === 'pending' ? 'pending' : 'confirmed')
    setBarberAppointmentNotes(appointment?.notes || '')
    setError('')
    setNotice('')
    setBarberAppointmentOpen(true)
  }

  const saveBarberAppointment = async (event: FormEvent) => {
    event.preventDefault()
    if (!barberProfile || !shop || barberAppointmentBusy) return
    if (!barberAppointmentService || !/^\d{4}-\d{2}-\d{2}$/.test(barberAppointmentDate)
      || !/^([01]\d|2[0-3]):[0-5]\d$/.test(barberAppointmentTime)) {
      setError('Selecione serviço, data e horário válidos.')
      return
    }
    const phone = barberAppointmentPhone.replace(/\D/g, '')
    if (phone.length > 0 && ![10,11,12,13].includes(phone.length)) {
      setError('Se informar o WhatsApp, use um número válido com DDD.')
      return
    }
    const dateTime = new Date(barberAppointmentDate+'T'+barberAppointmentTime+':00-03:00')
    if (Number.isNaN(dateTime.getTime()) || dateTime.getTime() <= Date.now()) {
      setError('Escolha uma data e horário futuros.')
      return
    }
    const serviceDuration = services.find(service => service.id === barberAppointmentService)?.duration_minutes || 30
    if (!isWithinOpeningHours(normalizedOpeningHours((shop as Shop & {opening_hours?: OpeningHours}).opening_hours), barberAppointmentDate, barberAppointmentTime, serviceDuration)) { setError('Escolha um horário dentro do expediente da barbearia.'); return }
    setBarberAppointmentBusy(true)
    setError('')
    setNotice('')
    try {
      const { error: saveError } = barberCutMembership && !barberAppointmentEditing
        ? await supabase.rpc('cut_subscription_staff_book',{p_subscription:barberCutMembership,p_barber:barberProfile.id,p_starts_at:dateTime.toISOString(),p_notes:barberAppointmentNotes.trim()||null})
        : await supabase.rpc('barber_save_appointment', {
          p_appointment_id: barberAppointmentEditing?.id || null,
          p_service_id: barberAppointmentService,
          p_starts_at: dateTime.toISOString(),
          p_client_name: barberAppointmentName.trim(),
          p_client_phone: barberAppointmentPhone,
          p_notes: barberAppointmentNotes.trim() || null,
          p_status: barberAppointmentStatus,
        })
      if (saveError) throw saveError
      setBarberAppointmentOpen(false)
      setBarberAppointmentEditing(null)
      setAppointmentDate(barberAppointmentDate)
      dailyAgenda.reload()
      await refreshDashboard()
      setNotice(barberAppointmentStatus === 'cancelled' ? 'Agendamento cancelado.' :
        barberAppointmentEditing ? 'Agendamento atualizado com sucesso.' : 'Novo agendamento criado com sucesso.')
    } catch (error) {
      const message = (error as {message?:string})?.message || ''
      setError(/barber_save_appointment|schema cache|could not find the function/i.test(message)
        ? 'A função de agendamentos do barbeiro ainda não foi instalada no Supabase. Execute a migração SQL desta atualização.'
        : message || 'Não foi possível salvar. Verifique os dados e o horário.')
    } finally {
      setBarberAppointmentBusy(false)
    }
  }

  const updateAppointmentStatus = async (appointment: Appointment, status: Appointment['status']) => {
    setError('')
    if (appointment.status === 'completed' && status !== 'completed') {
      setError('Este atendimento já foi fechado. Não altere o status para evitar duplicar vendas e pagamentos.')
      return
    }
    if (status === 'completed') {
      setCompletionAppointment(appointment)
      setCompletionPaymentMethod('pix')
      setCompletionDiscount('0')
      setCompletionDiscountReason('')
      setCompletionItems([])
      setCompletionProductId('')
      setCompletionProductQuantity('1')
      return
    }
    const { error: e } = await supabase.from('appointments').update({ status }).eq('id', appointment.id).eq('barbershop_id', shop?.id)
    if (e) setError(friendlyError(e))
    else { dailyAgenda.reload(); setNotice('Status do atendimento atualizado.'); await refreshDashboard() }
  }

  const addCompletionProduct = () => {
    const product = products.find(p => p.id === completionProductId && p.active)
    const quantity = Number(completionProductQuantity)
    if (!product) { setError('Selecione um produto válido.'); return }
    if (!Number.isInteger(quantity) || quantity < 1) { setError('Informe uma quantidade válida.'); return }
    const alreadyAdded = completionItems.find(item => item.product_id === product.id)?.quantity || 0
    if (alreadyAdded + quantity > product.stock_quantity) { setError('A quantidade ultrapassa o estoque disponível de ' + product.name + '.'); return }
    setCompletionItems(items => {
      const existing = items.find(item => item.product_id === product.id)
      return existing
        ? items.map(item => item.product_id === product.id ? { ...item, quantity: item.quantity + quantity } : item)
        : [...items, { product_id: product.id, quantity }]
    })
    setCompletionProductId('')
    setCompletionProductQuantity('1')
    setError('')
  }

  const confirmAppointmentCompletion = async () => {
    if (!completionAppointment) return
    const discount = Number(completionDiscount)
    const servicePrice = Number(completionAppointment.price_at_booking ?? services.find(s => s.id === completionAppointment.service_id)?.price ?? 0)
    if (!Number.isFinite(discount) || discount < 0 || discount > servicePrice) {
      setError('O desconto deve ser maior ou igual a zero e não pode ultrapassar o valor do serviço.')
      return
    }
    if (discount > 0 && !completionDiscountReason.trim()) {
      setError('Informe o motivo do desconto.')
      return
    }
    setBusy(true)
    setError('')
    const { error: completionError } = await supabase.rpc('complete_appointment_with_payment', {
      p_appointment_id: completionAppointment.id,
      p_payment_method: completionPaymentMethod,
      p_discount_amount: discount,
      p_discount_reason: completionDiscountReason.trim() || null,
      p_products: completionItems,
    })
    if (completionError) {
      setError(friendlyError(completionError, completionError.message || 'Não foi possível finalizar o atendimento.'))
      setBusy(false)
      return
    }
    setCompletionAppointment(null)
    setCompletionItems([])
    setCompletionDiscount('0')
    setCompletionDiscountReason('')
    setNotice('Atendimento concluído! Pagamento e vendas registrados e estoque atualizado.')
    await refreshDashboard()
    setBusy(false)
  }


  useEffect(() => {
    setWhatsappQr('')
    setWhatsappPairingCode('')
    setWhatsappConnected(false)
    setWhatsappLinkedMasked('')
    setWhatsappConnectionState('')
    setWhatsappPairingGeneratedAt(null)
    setWhatsappInstance('')
    setWhatsappPhone(shop?.phone || '')
  }, [shop?.id])

  const connectWhatsApp = async (mode: 'qr' | 'pairing' | 'status' = whatsappMethod) => {
    if (!shop?.id || whatsappBusy) return
    const digits = whatsappPhone.replace(/\D/g, '')
    const localPhone = digits.startsWith('55') && (digits.length === 12 || digits.length === 13)
      ? digits.slice(2) : digits
    if ((mode === 'pairing' || (mode === 'status' && whatsappMethod === 'pairing')) && ![10, 11].includes(localPhone.length)) {
      setError('Informe o número do WhatsApp com DDD (ex.: 54999999999).')
      return
    }
    setWhatsappBusy(true)
    setWhatsappConnected(false)
    setWhatsappLinkedMasked('')
    if (mode !== 'status') {
      setWhatsappPairingGeneratedAt(null)
      setWhatsappConnectionState('')
    }
    if (mode !== 'status') {
      setWhatsappQr('')
      setWhatsappPairingCode('')
    }
    setError('')
    setNotice('')
    try {
      const { data, error: invokeError } = await supabase.functions.invoke('whatsapp-connect', {
        body: {
          barbershop_id: shop.id,
          mode,
          ...((mode === 'pairing' || (mode === 'status' && whatsappMethod === 'pairing'))
            ? { phone: '55' + localPhone } : {}),
        },
      })
      if (invokeError || data?.error) {
        let message = data?.error || invokeError?.message || 'Não foi possível iniciar a conexão.'
        try {
          const response = (invokeError as any)?.context
          const payload = response?.clone ? await response.clone().json() : null
          if (payload?.error) message = payload.error
        } catch { /* mantém a mensagem recebida */ }
        throw new Error(message)
      }
      setWhatsappInstance(data?.instance_name || '')
      setWhatsappConnected(Boolean(data?.connected))
      setWhatsappLinkedMasked(data?.linked_number_masked || '')
      setWhatsappConnectionState(data?.connection_state || '')
      if (data?.connected) {
        setWhatsappQr('')
        setWhatsappPairingCode('')
        setNotice(data?.message || 'Sessão ativa na Evolution. Confira o WhatsApp no celular.')
      } else if (mode === 'status') {
        setNotice(data?.message || 'O WhatsApp ainda não foi vinculado. Confirme no celular e verifique novamente.')
      } else if (mode === 'pairing') {
        if (!data?.pairing_code) throw new Error('Código indisponível. Tente novamente ou escolha QR Code.')
        setWhatsappPairingCode(String(data.pairing_code).replace(/[^a-zA-Z0-9]/g, '').toUpperCase())
        setWhatsappPairingGeneratedAt(Date.now())
        setNotice('Código recebido da Evolution. A conexão só estará pronta quando o WhatsApp confirmar e o status mudar para conectado.')
      } else {
        if (!data?.qrcode) throw new Error('A conexão foi criada, mas o QR Code não foi recebido.')
        setWhatsappQr(data.qrcode)
        setNotice('QR Code gerado. Escaneie com o WhatsApp da barbearia.')
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : messageOf(e))
    } finally {
      setWhatsappBusy(false)
    }
  }

  useEffect(() => {
    if (!shop?.id || whatsappConnected || !whatsappPairingCode || whatsappMethod !== 'pairing') return
    // Apenas verifica o status. Não gera novos códigos nem reinicia a instância.
    let active = true
    const timer = window.setInterval(async () => {
      if (!active || document.hidden) return
      try {
        const raw = whatsappPhone.replace(/\D/g, '')
        const local = raw.startsWith('55') && (raw.length === 12 || raw.length === 13)
          ? raw.slice(2) : raw
        const {data,error} = await supabase.functions.invoke('whatsapp-connect',{
          body:{barbershop_id:shop.id,mode:'status',phone:'55'+local}
        })
        if (!active || error || data?.error) return
        setWhatsappConnectionState(data?.connection_state||'')
        setWhatsappConnected(Boolean(data?.connected))
        if (data?.connected) {
          setWhatsappLinkedMasked(data?.linked_number_masked||'')
          setWhatsappPairingCode('')
          setWhatsappPairingGeneratedAt(null)
          setNotice('WhatsApp conectado e verificado! A IA já pode usar este número.')
        }
      } catch { /* Falhas transitórias não devem apagar o código exibido. */ }
    }, 7000)
    return () => {active = false; window.clearInterval(timer)}
  }, [shop?.id, whatsappConnected, whatsappMethod, whatsappPairingCode, whatsappPhone])

  const copyPairingCode = async () => {
    if (!whatsappPairingCode) return
    try {
      await navigator.clipboard.writeText(whatsappPairingCode)
      setNotice('Código copiado! Digite-o em Aparelhos conectados no WhatsApp.')
    } catch {
      setNotice('Código: ' + whatsappPairingCode)
    }
  }


  const startPlanCheckout = async (planCode: 'inicio' | 'premium' | 'definitivo') => {
    if (!shop || paymentBusy) return
    setPaymentBusy(true)
    setError('')
    setNotice('')
    try {
      const {data,error:invokeError}=await supabase.functions.invoke('mercado-pago-checkout',{
        body:{barbershop_id:shop.id,plan_code:planCode,action:'create'}
      })
      if(invokeError||data?.error){
        let message=data?.error||invokeError?.message||'O checkout está indisponível.'
        try{const ctx=(invokeError as any)?.context;const payload=ctx?.clone?await ctx.clone().json():null;if(payload?.error)message=payload.error}catch{}
        throw new Error(message)
      }
      if(typeof data?.checkout_url!=='string'||!data.checkout_url.startsWith('https://'))
        throw new Error('O Mercado Pago não retornou um link válido.')
      setPaymentOrder(data.order_id||'')
      setPaymentStatus('pending')
      window.location.assign(data.checkout_url)
    }catch(e){
      setError(e instanceof Error?e.message:'Não foi possível iniciar o pagamento.')
    }finally{setPaymentBusy(false)}
  }

  const checkPlanPayment = async (orderId = paymentOrder, paymentId = '') => {
    if(!shop?.id || !orderId || paymentBusy) return
    setPaymentBusy(true)
    setError('')
    try {
      const {data,error:invokeError}=await supabase.functions.invoke('mercado-pago-checkout',{
        body:{action:'status',barbershop_id:shop.id,order_id:orderId,payment_id:paymentId}
      })
      if(invokeError||data?.error){
        let message=data?.error||invokeError?.message||'Não foi possível consultar o pagamento.'
        try{const ctx=(invokeError as any)?.context;const payload=ctx?.clone?await ctx.clone().json():null;if(payload?.error)message=payload.error}catch{}
        throw new Error(message)
      }
      setPaymentOrder(orderId)
      setPaymentStatus(String(data.status||'pending'))
      if(data.status==='approved'){
        setNotice('Pagamento aprovado pelo Mercado Pago! Seu plano foi liberado.')
        await refreshDashboard()
      }else{
        setNotice('Pagamento ainda não confirmado pelo Mercado Pago. Seu plano não será liberado antes da aprovação.')
      }
    }catch(e){setError(e instanceof Error?e.message:'Falha na consulta do pagamento.')}
    finally{setPaymentBusy(false)}
  }

  useEffect(()=>{
    if(!shop?.id) return
    const params=new URLSearchParams(window.location.search)
    const orderId=params.get('pedido')||''
    const paymentId=params.get('payment_id')||params.get('collection_id')||''
    if(!/^[0-9a-f-]{36}$/i.test(orderId) || !params.has('pagamento')) return
    window.history.replaceState(null,'',window.location.pathname)
    setTab('plan')
    setPaymentOrder(orderId)
    void checkPlanPayment(orderId,paymentId)
  },[shop?.id])

  const copyLink = async () => {
    if (!shop) return
    const link = window.location.origin + '/b/' + shop.slug
    try { await navigator.clipboard.writeText(link); setNotice('Link copiado! Envie aos seus clientes.') }
    catch { setNotice('Copie o link: ' + link) }
  }

  const shopSettingsDirty = Boolean(shop && (
    shopNameInput.trim() !== shop.name || shopInstagramInput.trim() !== (shop.instagram_url || '') || shopPhoneInput.trim() !== (shop.phone || '') ||
    slugify(shopSlugInput) !== shop.slug || shopDescriptionInput.trim() !== (shop.description || '') ||
    shopAddressInput.trim() !== (shop.address || '') || shopLogoUrlInput !== (shop.logo_url || '') ||
    shopCoverUrlInput !== (shop.cover_url || '') || shopThemeInput !== (shop.theme_color || '#d9b77b') || shopPublicThemeInput !== normalizePublicTheme(shop.public_theme)
  ))

  const shopHoursDirty = Boolean(shop && JSON.stringify(normalizedOpeningHours(shopHoursInput)) !== JSON.stringify(normalizedOpeningHours(shop.opening_hours)))
  const activeDaysCount = Object.values(shopHoursInput).filter(day=>day.enabled).length
  const breakDaysCount = Object.values(shopHoursInput).filter(day=>day.enabled && day.breakEnabled).length
  const dailyAgenda = useAgendaDay(shop?.id, appointmentDate, !!shop && !publicSlug && (tab === 'appointments' || !!barberProfile), appointments, barberProfile?.id)
  const agendaDayConfig = shop ? normalizedOpeningHours(shop.opening_hours)[dayKey(appointmentDate)] : undefined
  const managedAppointments = useMemo(() => {
    const q = appointmentQuery.trim().toLocaleLowerCase('pt-BR')
    return (appointmentAllDates ? appointments : dailyAgenda.rows).filter(a => {
      if (!appointmentAllDates && localDate(new Date(a.starts_at)) !== appointmentDate) return false
      if (appointmentBarberFilter && a.barber_id !== appointmentBarberFilter) return false
      if (appointmentStatusFilter && a.status !== appointmentStatusFilter) return false
      if (!q) return true
      const barber = barbers.find(b => b.id === a.barber_id)?.name || ''
      const service = services.find(s => s.id === a.service_id)?.name || ''
      return [a.client_name, a.client_phone, barber, service, a.notes || ''].some(value => value.toLocaleLowerCase('pt-BR').includes(q))
    }).sort((a,b) => appointmentSort === 'asc' ? a.starts_at.localeCompare(b.starts_at) : b.starts_at.localeCompare(a.starts_at))
  }, [appointments, dailyAgenda.rows, appointmentAllDates, appointmentDate, appointmentBarberFilter, appointmentStatusFilter, appointmentQuery, appointmentSort, barbers, services])
  const exportAppointmentsCsv = () => {
    const clean = (value: unknown) => {
      const text = String(value ?? '').replace(/\r?\n/g,' ')
      const safe = /^[\s]*[=+\-@\t\r]/.test(text) ? "'" + text : text
      return '"' + safe.replace(/"/g, '""') + '"'
    }
    const rows: unknown[][] = [['Data','Horário','Cliente','Telefone','Barbeiro','Serviço','Duração (min)','Valor (R$)','Status','Observações']]
    managedAppointments.forEach(a => {
      const service = services.find(s => s.id === a.service_id)
      rows.push([formatDate(a.starts_at),formatTime(a.starts_at),a.client_name,a.client_phone,
        barbers.find(b => b.id === a.barber_id)?.name || '',service?.name || '',
        service?.duration_minutes || '',Number(a.price_at_booking ?? service?.price ?? 0).toFixed(2).replace('.',','),
        ({pending:'Pendente',confirmed:'Confirmado',completed:'Concluído',cancelled:'Cancelado',no_show:'Não compareceu'} as Record<string,string>)[a.status],a.notes || ''])
    })
    const csv = '\uFEFF' + rows.map(row => row.map(clean).join(';')).join('\r\n')
    const url = URL.createObjectURL(new Blob([csv], {type:'text/csv;charset=utf-8;'}))
    const link = document.createElement('a')
    link.href = url
    link.download = 'agendamentos-' + (appointmentAllDates ? 'todos' : appointmentDate) + '.csv'
    link.click()
    URL.revokeObjectURL(url)
  }
  const todayAppointments = useMemo(() => appointments.filter(a => localDate(new Date(a.starts_at)) === today() && a.status !== 'cancelled'), [appointments])
  const revenue = appointments.filter(a => a.status === 'completed').reduce((sum, a) => sum + Math.max(0, Number(a.price_at_booking ?? services.find(s => s.id === a.service_id)?.price ?? 0) - Number(a.discount_amount || 0)), 0)
  const monthAppointments = appointments.filter(a => a.status === 'completed' && localDate(new Date(a.starts_at)).slice(0, 7) === accountingMonth)
  const cutMonthPaid = cutMembers.filter(m=>m.activated_at&&localDate(new Date(m.activated_at)).slice(0,7)===accountingMonth)
  const cutMonthRevenue = cutMonthPaid.reduce((sum,m)=>sum+Number(m.price_paid||0),0)
  const cutActiveTotal = cutMembers.filter(m=>m.status==='active'&&m.ends_at&&new Date(m.ends_at).getTime()>Date.now()).length
  const monthSales = productSales.filter(s => localDate(new Date(s.created_at)).slice(0, 7) === accountingMonth)
  const monthExpenses = expenses.filter(e => e.expense_date.slice(0, 7) === accountingMonth)
  const serviceRevenue = monthAppointments.reduce((sum, a) => sum + Math.max(0, Number(a.price_at_booking ?? services.find(s => s.id === a.service_id)?.price ?? 0) - Number(a.discount_amount || 0)), 0)
  const productRevenue = monthSales.reduce((sum, s) => sum + Number(s.total || 0), 0)
  const productCostTotal = monthSales.reduce((sum, s) => sum + Number(s.cost_at_sale || 0) * Number(s.quantity || 0), 0)
  const expenseTotal = monthExpenses.reduce((sum, e) => sum + Number(e.amount || 0), 0)
  const expenseBreakdown = Object.entries(monthExpenses.reduce((groups, expense) => { groups[expense.category] = (groups[expense.category] || 0) + Number(expense.amount || 0); return groups }, {} as Record<string, number>)).map(([category, amount]) => ({category, amount})).sort((a,b)=>b.amount-a.amount)
  const morningCompleted = monthAppointments.filter(a=>Number(formatTime(a.starts_at).slice(0,2))<12).length
  const afternoonCompleted = monthAppointments.filter(a=>Number(formatTime(a.starts_at).slice(0,2))>=12).length
  const commissionTotal = barbers.reduce((sum, barber) => sum + monthAppointments.filter(a => a.barber_id === barber.id).reduce((part, a) => part + Math.max(0, Number(a.price_at_booking ?? services.find(s => s.id === a.service_id)?.price ?? 0) - Number(a.discount_amount || 0)) * Number(barber.commission_percent || 0) / 100, 0), 0)
  const estimatedProfit = serviceRevenue + productRevenue + cutMonthRevenue - productCostTotal - commissionTotal - expenseTotal
  const lowStockProducts = products.filter(p => p.active && p.stock_quantity <= p.min_stock)
  const trackedAppointments = appointments.filter(a => a.status !== 'cancelled')
  const noShowCount = appointments.filter(a => a.status === 'no_show').length
  const noShowRate = trackedAppointments.length ? Math.round(noShowCount / trackedAppointments.length * 100) : 0
  const topService = services.map(s => ({...s, total: appointments.filter(a => a.status === 'completed' && a.service_id === s.id).length})).sort((x,y) => y.total-x.total)[0]
  const topBarber = barbers.map(b => ({...b, total: appointments.filter(a => a.status === 'completed' && a.barber_id === b.id).reduce((n,a) => n + Math.max(0, Number(a.price_at_booking ?? services.find(s => s.id === a.service_id)?.price ?? 0) - Number(a.discount_amount || 0)),0)})).sort((x,y) => y.total-x.total)[0]
  const selectedPublicService = publicShop?.services.find(s => s.id === publicService)
  const selectedPublicBarber = publicShop?.barbers.find(b => b.id === publicBarber)
  const galleryImages = useMemo(() => {
    if (!publicShop) return []
    const candidates = [
      publicShop.cover_url ? { url: publicShop.cover_url, title: 'Conheça nosso espaço', type: 'Nossa barbearia' } : null,
      ...publicShop.services.filter(s => s.photo_url).map(s => ({ url: s.photo_url as string, title: s.name, type: 'Nosso trabalho' })),
      ...publicShop.barbers.filter(b => b.photo_url).map(b => ({ url: b.photo_url as string, title: b.name, type: 'Nossa equipe' })),
    ].filter((item): item is { url: string; title: string; type: string } => Boolean(item?.url))
    return candidates.filter((item, index, all) => all.findIndex(other => other.url === item.url) === index)
  }, [publicShop])

  useEffect(() => {
    setGalleryIndex(0)
    if (galleryImages.length < 2) return
    const timer = window.setInterval(() => setGalleryIndex(index => (index + 1) % galleryImages.length), 5000)
    return () => window.clearInterval(timer)
  }, [galleryImages])
  const publicSlots = useMemo(() => {
    if (!publicShop || !publicDate || !selectedPublicService || !publicBarber) return []
    const slots: string[] = []
    const now = Date.now()
    for (let minutes = 0; minutes < 24 * 60; minutes += 30) {
      const hh = String(Math.floor(minutes / 60)).padStart(2, '0')
      const mm = String(minutes % 60).padStart(2, '0')
      if (!isWithinOpeningHours(publicHours, publicDate, hh + ':' + mm, selectedPublicService.duration_minutes)) continue
      const start = new Date(publicDate + 'T' + hh + ':' + mm + ':00-03:00')
      if (start.getTime() <= now) continue
      slots.push(hh + ':' + mm)
    }
    return slots
  }, [publicShop, publicDate, selectedPublicService, publicBarber, publicHours])

  const [busySlots, setBusySlots] = useState<{ starts_at: string; ends_at: string }[]>([])
  const [busySlotsKey, setBusySlotsKey] = useState('')
  const fetchBusySlots = useCallback(async () => {
    if (!publicShop || !publicDate || !publicBarber) {
      setBusySlots([])
      return [] as { starts_at: string; ends_at: string }[]
    }
    const { data, error: queryError } = await supabase.rpc('get_public_busy_slots', {
      p_slug: publicShop.slug, p_date: publicDate, p_barber_id: publicBarber,
    })
    if (queryError) throw queryError
    const latest = (data || []) as { starts_at: string; ends_at: string }[]
    setBusySlots(latest)
    setBusySlotsKey(`${publicShop.slug}:${publicDate}:${publicBarber}`)
    return latest
  }, [publicShop?.slug, publicDate, publicBarber])

  // Atualiza disponibilidade em outras abas/dispositivos e ao voltar para a página.
  useEffect(() => {
    if (!publicShop || !publicDate || !publicBarber) { setBusySlots([]); return }
    let active = true
    const refresh = () => {
      void fetchBusySlots().catch(() => {
        if (active) setError('Não foi possível atualizar a agenda. Atualize a página antes de tentar novamente.')
      })
    }
    refresh()
    const timer = window.setInterval(refresh, 10000)
    const onFocus = () => refresh()
    const onVisibility = () => { if (document.visibilityState === 'visible') refresh() }
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      active = false
      window.clearInterval(timer)
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [publicShop?.slug, publicDate, publicBarber, fetchBusySlots])

  const selectedSlotKey = publicShop && publicBarber ? `${publicShop.slug}:${publicDate}:${publicBarber}` : ''
  const slotsReady = Boolean(selectedSlotKey && busySlotsKey === selectedSlotKey)
  const availableSlots = (slotsReady ? publicSlots : []).filter(slot => {
    if (!selectedPublicService) return false
    const start = new Date(publicDate + 'T' + slot + ':00-03:00').getTime()
    const end = start + selectedPublicService.duration_minutes * 60000
    return !busySlots.some(item => start < new Date(item.ends_at).getTime() && end > new Date(item.starts_at).getTime())
  })

  const bookPublic = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!publicShop || !selectedPublicService || !publicBarber || !publicTime || !slotsReady || !availableSlots.includes(publicTime)) return
    if (busy) return
    const bookingCustomer = customer || saveCustomer(event)
    if (!bookingCustomer) return
    if (!validCustomerPhone(bookingCustomer.phone)) { setError('Informe um celular válido com DDD.'); return }
    setBusy(true); setError('')
    try {
      // Revalida no servidor imediatamente antes da tentativa de reserva.
      const latest = await fetchBusySlots()
      const startMs = new Date(publicDate + 'T' + publicTime + ':00-03:00').getTime()
      const endMs = startMs + selectedPublicService.duration_minutes * 60000
      const occupied = latest.some(item =>
        startMs < new Date(item.ends_at).getTime() && endMs > new Date(item.starts_at).getTime()
      )
      if (occupied) {
        setPublicTime('')
        setError('Esse horário acabou de ser reservado em outro dispositivo. Escolha outro horário.')
        return
      }
      const startAt = new Date(startMs).toISOString()
      const usingMembership = cutSelectedMembership && cutCustomerMemberships.some(m=>m.id===cutSelectedMembership&&m.status==='active'&&m.used<m.cuts_limit&&m.ends_at&&new Date(m.ends_at).getTime()>startMs+selectedPublicService.duration_minutes*60000)
      if(cutSelectedMembership && !usingMembership) {setError('Essa assinatura não cobre a data ou já atingiu o limite de cortes. Escolha outro horário ou agendamento avulso.');return}
      const { data, error: bookingError } = usingMembership
        ? await supabase.rpc('cut_subscription_book',{p_slug:publicShop.slug,p_subscription:cutSelectedMembership,p_token:bookingCustomer.token,p_barber:publicBarber,p_service:selectedPublicService.id,p_starts_at:startAt})
        : await supabase.rpc('customer_book',{
          p_slug: publicShop.slug, p_barber_id: publicBarber, p_service_id: selectedPublicService.id,
          p_starts_at: startAt, p_client_name: bookingCustomer.name, p_client_phone: bookingCustomer.phone, p_notes: publicNotes.trim() || null, p_token: bookingCustomer.token,
        })
      if (bookingError) {
        await fetchBusySlots().catch(() => undefined)
        setPublicTime('')
        const message = bookingError.message || ''
        setError(/exclusion|overlap|reservad|ocupad|horário/i.test(message)
          ? 'Esse horário acabou de ser reservado em outro dispositivo. Escolha outro horário.'
          : message)
      } else {
        setReturnToken('')
        if(returnOpt){
          try{
            const r=await supabase.rpc('agenda_return_request_v2',{a:usingMembership?data:data.id,t:bookingCustomer.token})
            if(typeof r.data==='string')setReturnToken(r.data)
          }catch{/* o lembrete é opcional e não altera a reserva */}
        }
        setReturnOpt(true)
        setPublicSuccess(usingMembership?{id:data,starts_at:startAt,shop_name:publicShop.name}:data)
        if(usingMembership) await loadCutMemberships(publicShop.slug,bookingCustomer.token)
        setCutSelectedMembership('')
        setPublicTime('')
      }
    } catch (e) {
      setError(messageOf(e))
    } finally {
      setBusy(false)
    }
  }


  const bookingQuickDates = Array.from({ length: 7 }, (_, offset) => {
    const date = new Date(new Date(today() + 'T12:00:00-03:00').getTime() + offset * 86400000)
    return {
      value: localDate(date),
      day: new Intl.DateTimeFormat('pt-BR', { day: '2-digit', timeZone: 'America/Sao_Paulo' }).format(date),
      weekday: offset === 0 ? 'Hoje' : new Intl.DateTimeFormat('pt-BR', { weekday: 'short', timeZone: 'America/Sao_Paulo' }).format(date).replace('.', ''),
    }
  })
  const timeGroups = [
    { label: 'Manhã', options: availableSlots.filter(slot => Number(slot.slice(0, 2)) < 12) },
    { label: 'Tarde', options: availableSlots.filter(slot => Number(slot.slice(0, 2)) >= 12 && Number(slot.slice(0, 2)) < 18) },
    { label: 'Noite', options: availableSlots.filter(slot => Number(slot.slice(0, 2)) >= 18) },
  ]
  const renderPublicBookingForm = () => {
    if (!publicShop) return null
    if (publicShop.services.length === 0 || publicShop.barbers.length === 0) {
      return <div className="empty-state"><Scissors size={28}/><h3>Agenda sendo preparada</h3><p>Esta barbearia ainda não cadastrou profissionais e serviços disponíveis.</p></div>
    }
    const activeStep = !publicService ? 1 : !publicBarber ? 2 : !publicTime || !availableSlots.includes(publicTime) ? 3 : 4
    return (
      <form id="booking-flow" className="booking-card booking-flow" onSubmit={bookPublic}>
        <div className="booking-flow-intro">
          <span className="eyebrow">AGENDAMENTO SIMPLES E RÁPIDO</span>
          <h2>Reserve seu horário</h2>
          <p>Escolha serviço, profissional e horário. Seus dados serão solicitados somente na finalização.</p>
        </div>
        <div className="booking-progress" aria-label={'Etapa ' + activeStep + ' de 4'}>
          {['Serviço', 'Profissional', 'Horário', 'Confirmar'].map((name, index) => (
            <span key={name} className={activeStep === index + 1 ? 'active' : activeStep > index + 1 ? 'complete' : ''}>
              <b>{activeStep > index + 1 ? <CheckCircle2 size={14}/> : index + 1}</b><small>{name}</small>
            </span>
          ))}
        </div>
        <section className="booking-step">
          <div className="booking-step-heading"><span>1</span><div><h3>Qual serviço você deseja?</h3><p>Toque em uma opção para continuar.</p></div></div>
          <div className="booking-service-grid" role="group" aria-label="Escolha o serviço">
            {publicShop.services.map(service => (
              <button type="button" key={service.id} aria-pressed={publicService === service.id}
                className={'booking-service-option' + (publicService === service.id ? ' selected' : '')}
                onClick={() => { setPublicService(service.id); setPublicTime(''); setError('') }}>
                {service.photo_url ? <img src={service.photo_url} alt="" loading="lazy"/> : <span className="booking-service-placeholder"><Scissors size={22}/></span>}
                <span className="booking-option-info"><strong>{service.name}</strong>{service.description && <small>{service.description}</small>}<em><Clock3 size={13}/> {service.duration_minutes} min</em></span>
                <span className="booking-option-price">{money(service.price)}</span>
                {publicService === service.id && <CheckCircle2 className="booking-option-check" size={18}/>}
              </button>
            ))}
          </div>
        </section>
        {publicService && <section className="booking-step">
          <div className="booking-step-heading"><span>2</span><div><h3>Com quem você quer agendar?</h3><p>Escolha o profissional.</p></div></div>
          <div className="booking-barber-grid" role="group" aria-label="Escolha o profissional">
            {publicShop.barbers.map(barber => (
              <button key={barber.id} type="button" aria-pressed={publicBarber === barber.id}
                className={'booking-barber-option' + (publicBarber === barber.id ? ' selected' : '')}
                onClick={() => { setPublicBarber(barber.id); setPublicTime(''); setError('') }}>
                {barber.photo_url ? <img src={barber.photo_url} alt="" loading="lazy"/> : <span className="booking-barber-placeholder"><Users size={21}/></span>}
                <strong>{barber.name}</strong>
                {publicBarber === barber.id && <CheckCircle2 size={18} className="booking-option-check"/>}
              </button>
            ))}
          </div>
        </section>}
        {publicService && publicBarber && <section className="booking-step">
          <div className="booking-step-heading"><span>3</span><div><h3>Escolha o dia e o horário</h3><p>Mostramos apenas horários que ainda estão livres.</p></div></div>
          <div className="booking-dates" role="group" aria-label="Próximos sete dias">
            {bookingQuickDates.map(date => (
              <button type="button" key={date.value} disabled={closedOn(publicHours,date.value)} title={closedOn(publicHours,date.value)?'Fechado':undefined} aria-pressed={publicDate === date.value}
                className={'booking-date-option' + (publicDate === date.value ? ' selected' : '')}
                onClick={() => { setPublicDate(date.value); setPublicTime(''); setError('') }}>
                <small>{date.weekday}</small><strong>{date.day}</strong>
              </button>
            ))}
          </div>
          <label className="booking-other-date">Ou escolha outra data
            <input aria-label="Outra data para agendamento" type="date" min={today()} value={publicDate}
              onChange={event => { setPublicDate(event.target.value); setPublicTime(''); setError('') }}/>
          </label>
          {!slotsReady ? <p className="booking-slots-feedback"><LoaderCircle size={16} className="spin"/> Buscando horários disponíveis...</p> :
            availableSlots.length ? <div className="booking-time-groups">
              {timeGroups.filter(group => group.options.length > 0).map(group => (
                <div key={group.label} className="booking-time-group">
                  <h4>{group.label}</h4>
                  <div className="slots-grid">{group.options.map(slot =>
                    <button type="button" key={slot} aria-pressed={publicTime === slot}
                      className={publicTime === slot ? 'slot selected' : 'slot'}
                      onClick={() => { setPublicTime(slot); setError('');setRegistrationPurpose(null);window.setTimeout(()=>document.getElementById('booking-checkout')?.scrollIntoView({behavior:'smooth',block:'start'}),50) }}>{slot}</button>
                  )}</div>
                </div>
              ))}
            </div> : <div className="booking-slots-feedback"><CalendarDays size={18}/> {closedOn(publicHours,publicDate)?'Barbearia fechada nesta data. Escolha outro dia.':'Nenhum horário livre nesse dia. Experimente outra data ou profissional.'}</div>}
          {slotsReady&&!customer&&availableSlots.length===0&&publicSlots.length>0&&!closedOn(publicHours,publicDate)&&<button type="button" className="btn btn-outline btn-full" onClick={()=>{setRegistrationPurpose('waitlist');window.setTimeout(()=>document.getElementById('customer-register')?.scrollIntoView({behavior:'smooth',block:'center'}),50)}}>Preencher dados para entrar na lista de espera</button>}
          {slotsReady&&customer&&!closedOn(publicHours,publicDate)&&<WaitlistJoin key={publicDate+publicBarber+publicService} slug={publicShop.slug} day={publicDate} barber={publicBarber} service={publicService} customer={customer} full={availableSlots.length===0&&publicSlots.length>0}/>}
        </section>}
        {publicService && publicBarber && publicTime && slotsReady && availableSlots.includes(publicTime) && <section id="booking-checkout" className="booking-step booking-checkout">
          <div className="booking-step-heading"><span>4</span><div><h3>Quase pronto!</h3><p>Confira os detalhes e confirme sua reserva.</p></div></div>
          <div className="booking-review">
            <div><span>Serviço</span><strong>{selectedPublicService?.name}</strong></div>
            <div><span>Profissional</span><strong>{selectedPublicBarber?.name}</strong></div>
            <div><span>Quando</span><strong>{formatDate(publicDate + 'T' + publicTime + ':00-03:00')} às {publicTime}</strong></div>
            <div><span>Valor</span><strong>{cutSelectedMembership?'Incluído na assinatura':money(Number(selectedPublicService?.price || 0))}</strong></div>
          </div>
          {customer?<div className="booking-customer-known">
            <div><small>Agendando para</small><strong>{customer?.name}</strong><span>{customer?.phone}</span></div>
            <button className="booking-inline-action" type="button" onClick={forgetCustomer}>Trocar cliente</button>
          </div>:<div className="booking-checkout-profile">
            <h4>Seus dados</h4>
            <label>Nome completo<input required minLength={2} maxLength={100} autoComplete="name" value={publicName} onChange={e=>setPublicName(e.target.value)} placeholder="Seu nome"/></label>
            <label>WhatsApp com DDD<input required type="tel" inputMode="tel" autoComplete="tel-national" maxLength={15} value={publicPhone} onChange={e=>setPublicPhone(e.target.value)} placeholder="(00) 90000-0000"/></label>
            {profileError&&<p className="alert alert-error" role="alert">{profileError}</p>}
            <small>Os dados ficam salvos neste aparelho. A barbearia poderá enviar mensagens de atendimento e lembrete do horário.</small>
          </div>}
          {cutCustomerMemberships.some(m=>m.status==='active'&&m.used<m.cuts_limit&&m.ends_at&&new Date(m.ends_at).getTime()>Date.now()&&cutPublicPlans.some(p=>p.id===m.plan_id&&p.eligible_service_id===selectedPublicService?.id))&&<label>Como deseja reservar?<select value={cutSelectedMembership} onChange={e=>setCutSelectedMembership(e.target.value)}><option value="">Agendamento avulso — pagar normalmente</option>{cutCustomerMemberships.filter(m=>m.status==='active'&&m.used<m.cuts_limit&&m.ends_at&&new Date(m.ends_at).getTime()>Date.now()&&cutPublicPlans.some(p=>p.id===m.plan_id&&p.eligible_service_id===selectedPublicService?.id)).map(m=><option key={m.id} value={m.id}>{m.plan_name} — {m.cuts_limit-m.used} corte(s) disponível(is)</option>)}</select></label>}
          <div className="public-return-notice"><span>{returnOpt?'Se você ainda não tiver marcado outro horário, poderá receber um lembrete de retorno pelo WhatsApp em 15 dias.':'Você optou por não receber o lembrete de retorno deste atendimento.'}</span><button type="button" onClick={()=>setReturnOpt(x=>!x)}>{returnOpt?'Não receber este lembrete':'Receber lembrete de retorno'}</button></div><label>Observação (opcional)<textarea rows={2} value={publicNotes} onChange={e => setPublicNotes(e.target.value)} placeholder="Algo que o profissional precisa saber?"/></label>
          {error&&<p className="alert alert-error" role="alert">{error}</p>}
          <button className="btn btn-primary btn-full booking-submit" disabled={busy} type="submit">
            {busy ? <LoaderCircle size={18} className="spin"/> : <CalendarCheck size={18}/>}
            {busy ? 'Confirmando...' : 'Finalizar agendamento'}
          </button>
          <p className="form-footnote"><ShieldCheck size={14}/> Seus dados são enviados apenas para esta barbearia.</p>
        </section>}
      </form>
    )
  }


  const renderPublicRegistration = () => {
    if (!publicShop) return null
    return <form id="customer-register" className="booking-card booking-register" onSubmit={event=>{if(saveCustomer(event)){setRegistrationPurpose(null)}}}>
      <h2>{registrationPurpose==='waitlist'?'Entrar na lista de espera':'Solicitar assinatura'}</h2>
      <p>Informe seus dados para continuar. Eles ficam salvos neste aparelho.</p>
      <label>Seu nome completo
        <input required minLength={2} maxLength={100} autoComplete="name"
          value={publicName} onChange={e => setPublicName(e.target.value)} placeholder="Digite seu nome" />
      </label>
      <label>Seu WhatsApp com DDD
        <input required type="tel" inputMode="numeric" autoComplete="tel-national"
          maxLength={15} value={publicPhone} onChange={e => setPublicPhone(e.target.value)}
          placeholder="(00) 90000-0000" />
      </label>
      {profileError && <div className="alert alert-error" role="alert">{profileError}</div>}
      <p className="booking-register-notice"><ShieldCheck size={16}/> Seus dados de acesso aos agendamentos ficam salvos neste navegador. Ao cadastrar, solicitaremos uma mensagem de boas-vindas para esse WhatsApp, se o número da barbearia estiver conectado. Esta mensagem é de atendimento, não uma promoção. Após confirmar seu horário, você também poderá receber um lembrete pelo WhatsApp cerca de uma hora antes do atendimento.</p>
      <button className="btn btn-primary btn-full booking-register-submit" type="submit">
        Salvar e continuar <ArrowRight size={17}/>
      </button>
    </form>
  }

  if (publicSlug) {
    const publicPageClass = 'booking-page booking-' + normalizePublicTheme(publicShop?.public_theme)
    if (busy && !publicShop && !error) return <main className={publicPageClass}><div className="booking-loading" role="status"><Brand/><LoaderCircle className="spin" size={25}/><p>Preparando seu agendamento...</p></div></main>
    if (publicSuccess) return <main className={publicPageClass}><section className="booking-card booking-success"><div className="success-icon"><CheckCircle2 size={36} /></div><span className="eyebrow">HORÁRIO RESERVADO</span><h1>{publicSuccess.status==='pending'?'Aguardando confirmação':'Agendamento confirmado!'}</h1>{returnToken&&<a className="btn btn-outline btn-sm" href={'/cancelar-lembretes#token='+returnToken}>Cancelar lembretes de retorno</a>}<p>Seu horário na <strong>{publicSuccess.shop_name}</strong> foi registrado.</p><div className="booking-summary"><span><CalendarDays size={17} /> {formatDate(publicSuccess.starts_at)}</span><span><Clock3 size={17} /> {formatTime(publicSuccess.starts_at)}</span></div><ShopWhatsApp phone={publicShop?.phone} when={formatDate(publicSuccess.starts_at)+' às '+formatTime(publicSuccess.starts_at)}/><p className="muted">Guarde as informações do seu horário. Em caso de necessidade, entre em contato diretamente com a barbearia.</p><p><strong>Obrigado por escolher nossa barbearia!</strong></p><p className="muted">Esperamos você no horário agendado.</p><button className="btn btn-primary btn-full" type="button" onClick={() => {setPublicSuccess(null); setPublicNotes('');window.setTimeout(()=>document.getElementById('customer-account')?.scrollIntoView({behavior:'smooth',block:'start'}),100)}}>Ver meus agendamentos</button><button className="btn btn-outline btn-full" type="button" onClick={() => {setPublicSuccess(null); setPublicNotes('')}}>Voltar à barbearia</button></section></main>
    return <main className={publicPageClass}><div className="booking-shell"><div className="booking-brand"><Brand /><span>AGENDAMENTO ONLINE</span></div>{publicShop ? <><header className="booking-heading" style={{ '--shop-accent': publicShop.theme_color || '#d9b77b' } as React.CSSProperties}><div className={"booking-hero" + (publicShop.cover_url ? " has-cover" : "")} style={publicShop.cover_url ? { backgroundImage: `linear-gradient(180deg, rgba(12,12,11,.36), rgba(12,12,11,.94)), url("${publicShop.cover_url}")` } : undefined}><div className="booking-hero-content">{publicShop.logo_url ? <img className="public-logo" src={publicShop.logo_url} alt={'Logo de ' + publicShop.name} /> : <div className="public-logo public-logo-fallback">{publicShop.name.slice(0, 1).toUpperCase()}</div>}<span className="eyebrow">AGENDA ONLINE</span><h1>{publicShop.name}</h1><LiveAvailability slug={publicShop.slug}/><p>{publicShop.description || 'Escolha o serviço, o profissional e o melhor horário para você.'}</p>{publicShop.address && <p className="public-address">{publicShop.address}</p>}{publicShop.services.length > 0 && publicShop.barbers.length > 0 && <a className="btn btn-primary public-booking-cta" href="#booking-flow">Agendar agora <ArrowRight size={17}/></a>}<div className="public-socials">{shopNumber(publicShop.phone)&&<a href={'https://wa.me/'+shopNumber(publicShop.phone)} target="_blank" rel="noopener noreferrer" aria-label="WhatsApp da barbearia"><MessageCircle size={16}/> WhatsApp</a>}{normalizeInstagram(publicShop.instagram_url||'')&&<a className="social-instagram" href={normalizeInstagram(publicShop.instagram_url||'')!} target="_blank" rel="noopener noreferrer" aria-label="Instagram da barbearia"><Instagram size={16}/> Instagram</a>}{customer&&<a className="social-account" href="#customer-account"><UserRound size={16}/> Minha conta</a>}</div></div></div></header>{error && <div className="alert alert-error">{error}</div>}{renderPublicBookingForm()}{!customer&&registrationPurpose&&renderPublicRegistration()}{!customer&&cutPublicPlans.length>0&&<section className="booking-card"><h3>Assinatura mensal de cortes</h3><button className="btn btn-outline btn-full" type="button" onClick={()=>{setRegistrationPurpose('subscription');window.setTimeout(()=>document.getElementById('customer-register')?.scrollIntoView({behavior:'smooth',block:'center'}),50)}}>Solicitar assinatura</button></section>}{customer && cutPublicPlans.length>0&&<section className="booking-card cut-public-panel" id="cut-subscription-plans"><div className="panel-title"><div><span className="eyebrow">OPCIONAL</span><h2>Assinatura mensal de cortes</h2><p>Peça seu plano e confirme o pagamento presencialmente na barbearia.</p></div><CalendarCheck size={23}/></div>
  <div className="cut-plans-grid">{cutPublicPlans.map(p=><article className="cut-plan-card" key={p.id}><strong>{p.name}</strong><b>{money(Number(p.price))}<small> / 30 dias</small></b><span>{p.cuts_per_month} corte(s) de {p.service_name||'serviço selecionado'} por período de 30 dias</span>{p.description&&<p>{p.description}</p>}<button type="button" className="btn btn-primary btn-full" disabled={cutPublicBusy||cutCustomerMemberships.some(m=>m.status==='pending'||m.status==='active'&&m.ends_at&&new Date(m.ends_at).getTime()>Date.now())} onClick={()=>void requestCutMembership(p.id)}>Solicitar assinatura</button></article>)}</div>
  <label>Forma de pagamento na barbearia<select value={cutRequestMethod} onChange={e=>setCutRequestMethod(e.target.value)}><option value="pix">PIX presencial (QR Code da barbearia)</option><option value="dinheiro">Dinheiro presencial</option><option value="cartao_presencial">Cartão na maquininha da barbearia</option></select></label>
  <p className="muted">Solicitar não ativa o plano nem processa a cobrança. O funcionário confirma o recebimento no painel antes de liberar os cortes.</p>
  {cutPublicMessage&&<p role="status">{cutPublicMessage}</p>}
  <div className="cut-memberships-self"><div className="cut-title-row"><h3>Minhas assinaturas</h3><button className="btn btn-outline btn-sm" type="button" onClick={()=>void loadCutMemberships(publicSlug!,customer.token)}>Atualizar</button></div>
  {cutCustomerMemberships.map(m=><div key={m.id} className="cut-member-row"><div><strong>{m.plan_name}</strong><small>{m.status==='pending'?'Aguardando pagamento e ativação':m.status==='active'?'Ativa':m.status==='expired'?'Vencida':'Cancelada'} · {m.used}/{m.cuts_limit} cortes utilizados</small>{m.ends_at&&<small>Válida até {formatDate(m.ends_at)}</small>}</div></div>)}
  {!cutCustomerMemberships.length&&<p className="muted">Você ainda não solicitou nenhuma assinatura.</p>}</div>
</section>}{customer&&<CustomerAccount key={publicShop.slug+customer.token} slug={publicShop.slug} customer={customer} memberships={cutCustomerMemberships} hasPlans={cutPublicPlans.length>0} membershipError={membershipError} membershipLoading={membershipLoading} onRefreshMemberships={()=>void loadCutMemberships(publicShop.slug,customer.token)} onForget={forgetCustomer} canRepeat={(a:CustomerAppointment)=>publicShop.services.some(x=>x.id===a.service_id)&&publicShop.barbers.some(x=>x.id===a.barber_id)} onRepeat={a=>{setPublicService(a.service_id);setPublicBarber(a.barber_id);setPublicDate(today());setPublicTime('');setCutSelectedMembership('');setError('');window.setTimeout(()=>document.getElementById('booking-flow')?.scrollIntoView({behavior:'smooth',block:'start'}),50)}}/>}<ShopWhatsApp phone={publicShop.phone}/>{galleryImages.length > 0 && <section className="photo-gallery" aria-label="Fotos da barbearia"><div className="gallery-heading"><span className="eyebrow">UM POUCO DO NOSSO TRABALHO</span><span className="gallery-counter">{galleryIndex + 1} / {galleryImages.length}</span></div><div className="gallery-stage"><img key={galleryImages[galleryIndex]?.url} src={galleryImages[galleryIndex]?.url} alt={galleryImages[galleryIndex]?.title || 'Foto da barbearia'} /><div className="gallery-shade" /><div className="gallery-caption"><span>{galleryImages[galleryIndex]?.type}</span><strong>{galleryImages[galleryIndex]?.title}</strong></div>{galleryImages.length > 1 && <><button className="gallery-arrow gallery-prev" type="button" aria-label="Foto anterior" onClick={() => setGalleryIndex(index => (index - 1 + galleryImages.length) % galleryImages.length)}><ChevronLeft size={20} /></button><button className="gallery-arrow gallery-next" type="button" aria-label="Próxima foto" onClick={() => setGalleryIndex(index => (index + 1) % galleryImages.length)}><ChevronRight size={20} /></button></>}</div>{galleryImages.length > 1 && <div className="gallery-dots">{galleryImages.map((image, index) => <button key={image.url} type="button" aria-label={'Ver foto ' + (index + 1)} className={index === galleryIndex ? 'gallery-dot active' : 'gallery-dot'} onClick={() => setGalleryIndex(index)} />)}</div>}</section>}{publicProducts.length > 0 && <section className="public-products"><div className="panel-title"><div><span className="eyebrow">PRODUTOS DISPONÍVEIS</span><h3>Produtos da barbearia</h3><p>Confira os produtos disponíveis para compra no estabelecimento.</p></div><Package /></div><div className="public-product-grid">{publicProducts.map(product => <article className="public-product-card" key={product.id}>{product.photo_url ? <img src={product.photo_url} alt={product.name} /> : <div className="public-product-placeholder"><Package size={26} /></div>}<div><small>{product.category || 'Produto'}</small><strong>{product.name}</strong>{product.description && <p>{product.description}</p>}<b>{money(product.price)}</b></div></article>)}</div></section>}</> : !busy && <div className="booking-card"><h2>Barbearia não encontrada</h2><p>Confira se o link está correto ou entre em contato com o estabelecimento.</p></div>}<footer className="booking-footer">Agendamento online com <strong>AgendaKopcode</strong></footer></div></main>
  }

  if (!authReady) return <LoadingScreen />

  const authPanel = !session && (<section className="auth-panel"><div className="auth-panel-top"><span className="eyebrow">{authMode === 'signup' ? 'COMECE AGORA' : 'BEM-VINDO DE VOLTA'}</span><h2>{authMode === 'signup' ? 'Crie seu espaço.' : 'Entre na sua conta.'}</h2><p>{authMode === 'signup' ? 'Configure sua barbearia em poucos passos.' : 'Acesse o painel da sua barbearia.'}</p></div>{error && <div className="alert alert-error">{error}</div>}{notice && <div className="alert alert-success">{notice}</div>}<form onSubmit={doAuth} className="form-stack">{authMode === 'signup' && <><label>Seu nome<input required value={authName} onChange={e => setAuthName(e.target.value)} placeholder="Como podemos chamar você?" /></label><label>Nome da barbearia<input required value={authShopName} onChange={e => setAuthShopName(e.target.value)} placeholder="Ex.: Barbearia Central" /></label></>}<label>E-mail<input type="email" name="username" required autoComplete="username" value={authEmail} onChange={e => setAuthEmail(e.target.value)} placeholder="voce@email.com" /></label><label>Senha<input type="password" name="password" required minLength={8} autoComplete={authMode === 'signup' ? 'new-password' : 'current-password'} value={authPassword} onChange={e => setAuthPassword(e.target.value)} placeholder="Mínimo de 8 caracteres" /></label><button className="btn btn-primary btn-full" disabled={busy} type="submit">{busy ? <LoaderCircle className="spin" size={18} /> : authMode === 'signup' ? <Sparkles size={18} /> : <ArrowRight size={18} />}{authMode === 'signup' ? 'Começar 14 dias grátis' : 'Entrar no painel'}</button>{authMode === 'login' && <p className="form-footnote"><ShieldCheck size={14}/> Sua sessão fica salva neste aparelho. Em um aparelho compartilhado, saia da conta ao terminar.</p>}</form>{authMode==='login'&&<p className="auth-switch"><button type="button" disabled={resetRequestBusy} onClick={()=>void requestOwnPasswordReset()}>{resetRequestBusy?'Enviando recuperação...':'Esqueci minha senha'}</button></p>}{!isBarberPortal && <p className="auth-switch">{authMode === 'signup' ? 'Já tem uma conta?' : 'Ainda não tem conta?'} <button onClick={() => { setAuthMode(authMode === 'signup' ? 'login' : 'signup'); setError(''); setNotice('') }}>{authMode === 'signup' ? 'Fazer login' : 'Criar conta'}</button></p>}<div className="auth-trial"><CheckCircle2 size={16} /> 14 dias grátis no plano Inicial. Sem cobrança automática.</div></section>)
  if (!session && !pathParts.length) return <Landing mode={authMode} onMode={mode => { setAuthMode(mode); setError(""); setNotice("") }}><Brand />{authPanel}</Landing>
  if (!session) return <main className="auth-page"><div className="auth-decoration auth-decoration-one" /><div className="auth-decoration auth-decoration-two" /><div className="auth-layout"><section className="auth-intro"><Brand /><span className="eyebrow">GESTÃO FEITA PARA BARBEARIAS</span><h1>Sua agenda em dia.<br /><span>Sua barbearia em outro nível.</span></h1><p>Organize horários, profissionais, serviços e clientes em um único espaço, com um link de agendamento para compartilhar.</p><div className="auth-benefits"><span><CalendarDays /> Agenda online para seus clientes</span><span><Users /> Gestão de profissionais e serviços</span><span><ShieldCheck /> Dados separados por barbearia</span></div>{!isBarberPortal && authMode === 'signup' && <div className="signup-plan-preview" aria-label="Planos e preços"><h3>Comece com 14 dias grátis</h3><p>Seu cadastro começa no plano Inicial, sem cartão e sem cobrança automática.</p><div className="signup-plan-grid">{[{name:'Inicial',price:'39,90',detail:'Até 2 profissionais · 14 dias grátis'},{name:'Intermediário',price:'49,90',detail:'Até 4 profissionais · Gestão financeira'},{name:'Definitivo',price:'59,90',detail:'Profissionais ilimitados'}].map(p=><article key={p.name}><strong>{p.name}</strong><b>R$ {p.price}<small> / 30 dias</small></b><span>{p.detail}</span></article>)}</div><small>Após o teste, escolha um plano. Pagamento online disponível após configurar a conta Mercado Pago.</small></div>}</section>{authPanel}</div><footer className="auth-footer">© {new Date().getFullYear()} AgendaKopcode · Organização para quem vive da barbearia.</footer></main>

  if (busy && !shop && !error) return <LoadingScreen />

  if (barberProfile && shop) {
    const barberCompleted = appointments.filter(a => a.status === 'completed')
    const barberRevenue = barberCompleted.reduce((sum, a) => sum + Math.max(0, Number(a.price_at_booking ?? services.find(s => s.id === a.service_id)?.price ?? 0) - Number(a.discount_amount || 0)), 0)
    const barberCommission = barberRevenue * Number(barberProfile.commission_percent || 0) / 100
    return <main className="app-shell"><ChristmasGreeting key={session.user.id} userId={session.user.id}/><div className="dashboard-area" style={{ marginLeft: 0, width: '100%' }}>
      <header className="dashboard-header"><PanelTheme key={session.user.id} user={session.user.id}/><div><span className="eyebrow">ÁREA DO PROFISSIONAL</span><h1>{barberProfile.name}</h1><p>{shop.name}</p><LiveAvailability slug={shop.slug} compact/></div><div className="header-actions"><button className="btn btn-outline btn-sm" type="button" onClick={()=>setBarberSection('notifications')}><Bell size={15} /> Notificações</button><button className="btn btn-primary btn-sm btn-logout" type="button" onClick={handleSignOut}><LogOut size={15} /><span>Sair da conta</span></button></div></header>
      {error && <div className="alert alert-error dashboard-alert">{error}</div>}
      {notice && <div className="alert alert-success dashboard-alert"><CheckCircle2 size={16}/>{notice}</div>}
      <div className="barber-shortcut-tabs" role="group" aria-label="Área do barbeiro">
        <button type="button" className={barberSection==='agenda'?'active':''} onClick={()=>setBarberSection('agenda')}><CalendarDays size={17}/> Minha agenda</button>
        <button type="button" className={barberSection==='notifications'?'active':''} onClick={()=>setBarberSection('notifications')}><Bell size={17}/> Notificações e tutorial</button>
      </div>
      {barberSection==='notifications'?<section className="content-section push-guide-section">
  <div className="page-intro"><div><span className="eyebrow">AVISOS NO CELULAR</span><h2>Notificações</h2><p>Instale a agenda como aplicativo e receba alertas de agendamentos no seu telefone.</p></div><Bell size={24}/></div>
  <section className="panel push-activation-card">
    <div className="push-activation-heading"><div className="push-activation-icon"><Bell size={24}/></div><div><h3>Ativar notificações neste aparelho</h3><p>Este login recebe apenas notificações dos seus próprios agendamentos. Ative em cada aparelho que desejar usar.</p></div></div>
    <div className="push-status-line" role="status">
      <span className={'push-status-dot '+(notificationSubscribed?'is-on':notificationPermission==='denied'?'is-off':'')}/>
      <strong>{notificationSubscribed?'Aparelho vinculado ao OneSignal':notificationPermission==='denied'?'Notificações bloqueadas':notificationPermission==='unsupported'?'Navegador incompatível':notificationPermission==='granted'?'Permissão concedida, inscrição pendente':'Notificações ainda não ativadas'}</strong>
    </div>
    <div className="push-activation-actions">
      <button type="button" className="btn btn-primary" disabled={notificationBusy||!pushReady||notificationPermission==='unsupported'} onClick={enablePushNotifications}>{notificationBusy?<LoaderCircle className="spin" size={16}/>:<Bell size={16}/>} {notificationBusy?'Ativando...':notificationSubscribed?'Sincronizar aparelho':'Ativar notificações'}</button>
      <button type="button" className="btn btn-outline" disabled={notificationBusy||!pushReady} onClick={getPushStatus}><CheckCircle2 size={16}/> Verificar status</button>
      <button type="button" className="btn btn-outline" disabled={!notificationSubscribed||notificationBusy} onClick={sendPushTest}><Bell size={16}/> Enviar notificação de teste</button>
    </div>
    {notificationMessage&&<p className="push-feedback">{notificationMessage}</p>}
    {isIphoneDevice()&&!isStandaloneApp()&&<p className="push-important"><AlertTriangle size={17}/> No iPhone, primeiro abra o AgendaKopcode pelo ícone da Tela de Início. O Safari aberto em uma aba não consegue receber os alertas push deste aplicativo.</p>}
  </section>
  <section className="panel push-tutorial-panel">
    <div className="push-guide-title"><div><span className="eyebrow">GUIA ILUSTRADO</span><h3>Instale e receba notificações</h3><p>Escolha seu celular e siga os passos na ordem. As imagens são ilustrações, e os nomes dos menus podem variar com a versão do sistema.</p></div><Smartphone size={23}/></div>
    <div className="push-os-tabs" role="group" aria-label="Escolha o celular">
      <button type="button" className={notificationDevice==='iphone'?'selected':''} aria-pressed={notificationDevice==='iphone'} onClick={()=>setNotificationDevice('iphone')}><Smartphone size={17}/> iPhone / Safari</button>
      <button type="button" className={notificationDevice==='android'?'selected':''} aria-pressed={notificationDevice==='android'} onClick={()=>setNotificationDevice('android')}><Smartphone size={17}/> Android / Chrome</button>
    </div>
    {notificationDevice==='iphone'?<div className="push-instructions">
      <IphoneTutorialVideo />
      <p className="push-guide-note"><ShieldCheck size={17}/> Necessário iOS 16.4 ou mais recente. Para receber notificações, o site deve estar instalado na Tela de Início e aberto por seu ícone.</p>
      <ol className="push-guide-steps">
        <li><span className="push-step-number">1</span><div><h4>Abra o site no Safari</h4><p>No iPhone, abra o aplicativo <strong>Safari</strong>, digite <strong>agenda.kopcode.com.br/barber</strong> e entre com seu login de profissional.</p><div className="push-illustration push-illustration-safari"><span className="push-ui-bar">Safari <span>•••</span></span><div className="push-ui-address">🔒 agenda.kopcode.com.br</div><div className="push-ui-site"><Scissors size={18}/> agenda<span>kopcode</span></div><div className="push-ui-bottom"><Share size={21}/><span>Toque em Compartilhar</span></div></div></div></li>
        <li><span className="push-step-number">2</span><div><h4>Toque em Compartilhar e Adicionar à Tela de Início</h4><p>Toque no botão de <strong>Compartilhar</strong> do Safari (quadrado com uma seta para cima). Procure <strong>Adicionar à Tela de Início</strong>. Se não aparecer, role a lista ou use <strong>Editar Ações</strong>.</p><div className="push-illustration push-menu-illustration"><div><Share size={17}/> Compartilhar</div><div className="push-menu-highlight"><Plus size={18}/> Adicionar à Tela de Início <Check size={18}/></div><div><Home size={17}/> Criar atalho</div></div></div></li>
        <li><span className="push-step-number">3</span><div><h4>Confirme a instalação</h4><p>Deixe marcada a opção <strong>Abrir como App</strong> quando aparecer e toque em <strong>Adicionar</strong>. Depois saia do Safari e toque no ícone <strong>AgendaKopcode</strong> criado na Tela de Início.</p><div className="push-illustration push-home-illustration"><div className="push-app-tile"><Scissors size={28}/></div><div><strong>AgendaKopcode</strong><small>Abra por este ícone, não por uma aba do Safari</small></div><CheckCircle2 size={20}/></div></div></li>
        <li><span className="push-step-number">4</span><div><h4>Ative os avisos dentro do aplicativo</h4><p>Já no aplicativo instalado, faça login, abra <strong>Notificações</strong> e toque em <strong>Ativar notificações</strong>. Quando o iPhone perguntar, escolha <strong>Permitir</strong>.</p><div className="push-illustration push-permission-illustration"><Bell size={25}/><strong>AgendaKopcode deseja enviar notificações</strong><div><span>Não Permitir</span><b>Permitir ✓</b></div></div></div></li>
        <li><span className="push-step-number">5</span><div><h4>Confirme nas configurações do iPhone</h4><p>Se não receber avisos, abra <strong>Ajustes → Notificações → AgendaKopcode</strong> e permita notificações, sons e banners. Verifique também o modo <strong>Foco / Não Perturbe</strong>. Volte ao aplicativo e toque em <strong>Verificar status</strong>.</p></div></li>
      </ol>
      <a href="https://support.apple.com/pt-br/guide/iphone/iphea86e5236/ios" target="_blank" rel="noopener noreferrer" className="push-guide-official">Ver tutorial oficial da Apple <ExternalLink size={14}/></a>
    </div>:<div className="push-instructions">
      <p className="push-guide-note"><ShieldCheck size={17}/> Recomendamos usar o Chrome atualizado e permitir notificações tanto no navegador quanto nas configurações do Android.</p>
      <ol className="push-guide-steps">
        <li><span className="push-step-number">1</span><div><h4>Abra o AgendaKopcode no Chrome</h4><p>No celular Android, abra o <strong>Google Chrome</strong>, visite <strong>agenda.kopcode.com.br/barber</strong> e faça login.</p><div className="push-illustration push-illustration-safari"><span className="push-ui-bar">Chrome <MoreVertical size={16}/></span><div className="push-ui-address">🔒 agenda.kopcode.com.br</div><div className="push-ui-site"><Scissors size={18}/> agenda<span>kopcode</span></div><div className="push-ui-bottom"><MoreVertical size={19}/><span>Abra o menu ⋮</span></div></div></div></li>
        <li><span className="push-step-number">2</span><div><h4>Instale na Tela inicial</h4><p>Toque nos <strong>três pontinhos (⋮)</strong>, no canto superior do Chrome. Escolha <strong>Instalar aplicativo</strong> ou <strong>Adicionar à tela inicial</strong> e confirme.</p><div className="push-illustration push-menu-illustration"><div><MoreVertical size={17}/> Menu do Chrome</div><div className="push-menu-highlight"><Plus size={18}/> Instalar aplicativo <Check size={18}/></div><div><Home size={17}/> Adicionar à tela inicial</div></div></div></li>
        <li><span className="push-step-number">3</span><div><h4>Abra o aplicativo instalado</h4><p>Procure o ícone <strong>AgendaKopcode</strong> na tela inicial. Abra por ele e faça login com sua conta de barbeiro.</p><div className="push-illustration push-home-illustration"><div className="push-app-tile"><Scissors size={28}/></div><div><strong>AgendaKopcode</strong><small>Acesso rápido à sua agenda</small></div><CheckCircle2 size={20}/></div></div></li>
        <li><span className="push-step-number">4</span><div><h4>Permita notificações</h4><p>Entre na seção <strong>Notificações</strong> e toque em <strong>Ativar notificações</strong>. Na mensagem do navegador ou Android, escolha <strong>Permitir</strong>.</p><div className="push-illustration push-permission-illustration"><Bell size={25}/><strong>Permitir que AgendaKopcode envie notificações?</strong><div><span>Bloquear</span><b>Permitir ✓</b></div></div></div></li>
        <li><span className="push-step-number">5</span><div><h4>Se não chegar, revise as permissões</h4><p>No Android, abra <strong>Configurações → Apps → AgendaKopcode (ou Chrome) → Notificações</strong> e ative. Confira se <strong>Não Perturbe</strong> ou economia de bateria não estão silenciando alertas. Volte e toque em <strong>Verificar status</strong>.</p></div></li>
      </ol>
      <a href="https://support.google.com/chrome/answer/9658361?co=GENIE.Platform%3DAndroid&hl=pt-BR" target="_blank" rel="noopener noreferrer" className="push-guide-official">Ver tutorial oficial do Chrome <ExternalLink size={14}/></a>
    </div>}
    <div className="push-final-help"><HelpCircle size={18}/><div><strong>Não recebeu nenhuma notificação?</strong><p>O botão ativa este aparelho. As mensagens chegam apenas quando um evento do sistema é enviado ao seu usuário. Após vincular o aparelho, use Enviar notificação de teste. Se trocou de celular ou reinstalou o app, ative novamente.</p></div></div>
  </section>
</section>:<section className="content-section"><WeekBrief shop={shop.id} key={shop.id}/><div className="welcome-row"><div><h2>Seu painel de desempenho</h2><p>Você tem acesso somente aos seus atendimentos e à sua comissão.</p></div><span className="date-chip"><CalendarDays size={16} /> {new Intl.DateTimeFormat('pt-BR', { dateStyle: 'full' }).format(new Date())}</span></div>
        <div className="metric-grid">
          <article className="metric-card"><div><span>Seus agendamentos</span><CalendarCheck size={18} /></div><strong>{appointments.filter(a => a.status !== 'cancelled').length}</strong><small>Histórico disponível no painel</small></article>
          <article className="metric-card"><div><span>Serviços concluídos</span><CheckCircle2 size={18} /></div><strong>{barberCompleted.length}</strong><small>Atendimentos finalizados</small></article>
          <article className="metric-card"><div><span>Faturamento dos seus serviços</span><Wallet size={18} /></div><strong>{money(barberRevenue)}</strong><small>Somente serviços concluídos</small></article>
          <article className="metric-card"><div><span>Sua comissão ({Number(barberProfile.commission_percent || 0)}%)</span><TrendingUp size={18} /></div><strong>{money(barberCommission)}</strong><small>Calculada sobre serviços concluídos</small></article>
        </div>
        <AgendaGrid key={shop.id+':'+barberProfile.id} date={appointmentDate} today={today()} onDate={setAppointmentDate} config={agendaDayConfig} barbers={[barberProfile]} services={services} appointments={dailyAgenda.rows} loading={dailyAgenda.loading} error={dailyAgenda.error} onReload={dailyAgenda.reload} onBook={(_barberId,time,serviceId)=>openBarberAppointment(null,{time,serviceId})} onEdit={openBarberAppointment}/>
        <section className="panel"><div className="panel-title"><div><h3>Histórico de agendamentos</h3><p>Consulte os atendimentos registrados.</p></div><button type="button" className="btn btn-primary btn-sm" onClick={() => openBarberAppointment()}><Plus size={15}/> Novo agendamento</button></div><div className="manage-list">
          {appointments.map(a => <div className="manage-row" key={a.id}><span className="manage-avatar"><CalendarCheck size={17} /></span><div className="manage-main"><strong>{a.client_name}</strong><small>{services.find(s => s.id === a.service_id)?.name || 'Serviço'} · {formatDate(a.starts_at)} às {formatTime(a.starts_at)}</small><small>{a.client_phone}</small></div><span className={'status-pill status-' + a.status}>{a.status==='completed'&&<CheckCircle2 size={13}/>}{({ pending: 'Pendente', confirmed: 'Confirmado', cancelled: 'Cancelado', completed: 'Concluído', no_show: 'Não compareceu' } as Record<string, string>)[a.status]}</span><strong>{money(Math.max(0, Number(a.price_at_booking ?? services.find(s => s.id === a.service_id)?.price ?? 0) - Number(a.discount_amount || 0)))}</strong>{(a.status==='pending'||a.status==='confirmed')&&<button type="button" className="btn btn-outline btn-sm" onClick={() => openBarberAppointment(a)}>Editar</button>}</div>)}
          {appointments.length === 0 && <div className="empty-state"><CalendarDays size={26} /><p>Você ainda não possui agendamentos.</p></div>}
        </div></section>
{(cutPlans.length>0||cutMembers.length>0)&&<section className="panel"><div className="panel-title"><div><h3>Assinaturas de cortes</h3><p>Solicitações de pagamento e planos ativos dos clientes desta barbearia.</p></div><button className="btn btn-outline btn-sm" type="button" onClick={()=>shop&&void loadCutStaff(shop.id)}>Atualizar</button></div>
{cutMessage&&<p role="status">{cutMessage}</p>}
{cutMembers.map(m=><div className="cut-staff-card" key={m.id}><div><strong>{m.client_name}</strong><small>{m.plan_name} · {money(Number(m.price_paid))} · {m.payment_method==='pix'?'PIX':m.payment_method==='dinheiro'?'Dinheiro':'Cartão presencial'}</small><small>{m.status==='pending'?'Aguardando pagamento':m.status==='active'?'Ativa':m.status==='expired'?'Vencida':'Cancelada'} · {m.used}/{m.cuts_limit} cortes</small></div>{m.status==='pending'&&<button type="button" className="btn btn-primary btn-sm" disabled={cutBusy} onClick={()=>void updateCutMembership(m.id,'activate')}>Confirmar recebimento / Ativar</button>}</div>)}
{!cutMembers.length&&<p className="muted">Nenhuma assinatura de cortes cadastrada.</p>}</section>}        <div className="privacy-banner"><ShieldCheck /><div><strong>Acesso individual protegido</strong><p>Seu login não permite consultar financeiro geral, outros profissionais ou dados de outra barbearia.</p></div></div>
      </section>}{barberAppointmentOpen && <div className="completion-modal-backdrop" role="presentation" onMouseDown={event => { if(event.target===event.currentTarget&&!barberAppointmentBusy)setBarberAppointmentOpen(false) }}>
  <section className="completion-modal barber-appointment-modal" role="dialog" aria-modal="true" aria-labelledby="barber-appointment-title">
    <div className="panel-title"><div><span className="eyebrow">MINHA AGENDA</span><h2 id="barber-appointment-title">{barberAppointmentEditing?'Editar agendamento':'Novo agendamento'}</h2><p>{barberProfile.name} · somente seus horários</p></div>
      <button type="button" className="icon-button" disabled={barberAppointmentBusy} onClick={()=>setBarberAppointmentOpen(false)} aria-label="Fechar"><X size={18}/></button>
    </div>
    <form onSubmit={saveBarberAppointment} className="form-stack barber-appointment-form">
      {barberAppointmentTime&&<div className="agenda-form-summary"><CalendarCheck size={18}/><span>{formatDate(barberAppointmentDate+'T12:00:00-03:00')} às <strong>{barberAppointmentTime}</strong> · {barberProfile.name}</span></div>}
      {!barberAppointmentEditing&&cutMembers.filter(m=>m.status==='active'&&m.used<m.cuts_limit&&m.ends_at&&new Date(m.ends_at).getTime()>Date.now()).length>0&&<label>Usar assinatura ativa (opcional)<select value={barberCutMembership} onChange={e=>{const id=e.target.value;setBarberCutMembership(id);setBarberSelectedCustomer('');const member=cutMembers.find(m=>m.id===id);if(member){setBarberAppointmentName(member.client_name);setBarberAppointmentPhone(nationalPhone(member.client_phone||''));setBarberAppointmentService(cutPlans.find(p=>p.id===member.plan_id)?.eligible_service_id||'')}}}><option value="">Atendimento avulso</option>{cutMembers.filter(m=>m.status==='active'&&m.used<m.cuts_limit&&m.ends_at&&new Date(m.ends_at).getTime()>Date.now()).map(m=><option key={m.id} value={m.id}>{m.client_name} · {m.plan_name} · {m.cuts_limit-m.used} corte(s) restante(s)</option>)}</select><small>Para o assinante, o valor do corte já está incluído na mensalidade.</small></label>}
      <CustomerNameSearch name={barberAppointmentName} selectedId={barberSelectedCustomer} customers={bookingCustomers} onName={name=>{if(barberSelectedCustomer||barberCutMembership)setBarberAppointmentPhone('');setBarberSelectedCustomer('');setBarberCutMembership('');setBarberAppointmentName(name)}} onSelect={customer=>{setBarberCutMembership('');setBarberSelectedCustomer(customer.id);setBarberAppointmentName(customer.full_name);setBarberAppointmentPhone(nationalPhone(customer.phone||''))}}/>
      <label>WhatsApp com DDD (opcional)<input type="tel" inputMode="tel" value={barberAppointmentPhone} onChange={event=>setBarberAppointmentPhone(event.target.value)} placeholder="(54) 99999-9999" /></label>
      <label>Serviço<select required value={barberAppointmentService} onChange={event=>setBarberAppointmentService(event.target.value)}><option value="">Selecione um serviço</option>{services.filter(service=>service.active).map(service=><option key={service.id} value={service.id}>{service.name} · {service.duration_minutes} min · {money(service.price)}</option>)}</select></label>
      <div className="barber-appointment-datetime">
        <label>Data<input required type="date" min={today()} value={barberAppointmentDate} onChange={event=>setBarberAppointmentDate(event.target.value)} /></label>
        <label>Horário<input required type="time" step="60" value={barberAppointmentTime} onChange={event=>setBarberAppointmentTime(event.target.value)} /></label>
      </div>
      {barberAppointmentEditing&&<label>Situação<select value={barberAppointmentStatus} onChange={event=>setBarberAppointmentStatus(event.target.value as 'pending'|'confirmed'|'cancelled')}><option value="confirmed">Confirmado</option><option value="pending">Pendente</option><option value="cancelled">Cancelar agendamento</option></select></label>}
      <label>Observações (opcional)<textarea rows={3} maxLength={500} value={barberAppointmentNotes} onChange={event=>setBarberAppointmentNotes(event.target.value)} placeholder="Preferências ou recados do cliente" /></label>
      <p className="muted">Respeite os dias e horários definidos pela barbearia. Horários ocupados não podem ser reservados novamente.</p>
      <div className="completion-actions"><button type="button" className="btn btn-outline" disabled={barberAppointmentBusy} onClick={()=>setBarberAppointmentOpen(false)}>Voltar</button><button type="submit" className="btn btn-primary" disabled={barberAppointmentBusy||!services.some(service=>service.active)}>{barberAppointmentBusy?<LoaderCircle size={16} className="spin"/>:<CheckCircle2 size={16}/>} {barberAppointmentBusy?'Salvando...':barberAppointmentEditing?'Salvar alterações':'Criar agendamento'}</button></div>
    </form>
  </section>
</div>}{upgradeOffer&&<div className="completion-modal-backdrop upgrade-backdrop" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)setUpgradeOffer(null)}}><section className="completion-modal upgrade-modal" role="dialog" aria-modal="true"><div className="panel-title"><div><span className="eyebrow">RECURSO DO PLANO</span><h2>Desbloqueie mais possibilidades</h2><p>{upgradeOffer.feature}</p></div><button className="icon-button" onClick={()=>setUpgradeOffer(null)} aria-label="Fechar"><X size={18}/></button></div><div className="upgrade-offer-copy"><strong>{upgradeOffer.requiredPlan==='premium'?'Intermediário':'Definitivo'}</strong><p>{upgradeOffer.detail}</p><p>{upgradeOffer.requiredPlan==='premium'?'O Intermediário amplia os limites e libera o controle financeiro completo.':'O Premium libera profissionais ilimitados.'}</p></div><div className="completion-actions"><button className="btn btn-outline" onClick={()=>setUpgradeOffer(null)}>Agora não</button><button className="btn btn-primary" onClick={()=>{setUpgradeOffer(null);setTab('plan')}}>Ver planos</button></div></section></div>}<footer className="dashboard-footer">© {new Date().getFullYear()} AgendaKopcode · Área do profissional.</footer>
    </div></main>
  }

  if (!shop) return <main className="auth-page"><div className="shop-setup-card"><Brand /><span className="eyebrow">QUASE PRONTO</span><h1>Configure sua barbearia</h1><p>Defina o nome e o link que seus clientes usarão para agendar.</p><div className="signup-plan-preview" aria-label="Planos e preços"><h3>Comece com 14 dias grátis</h3><p>Seu cadastro começa no plano Inicial, sem cartão e sem cobrança automática.</p><div className="signup-plan-grid">{[{name:'Inicial',price:'39,90',detail:'Até 2 profissionais · 14 dias grátis'},{name:'Intermediário',price:'49,90',detail:'Até 4 profissionais · Gestão financeira'},{name:'Definitivo',price:'59,90',detail:'Profissionais ilimitados'}].map(p=><article key={p.name}><strong>{p.name}</strong><b>R$ {p.price}<small> / 30 dias</small></b><span>{p.detail}</span></article>)}</div><small>Após o teste, escolha um plano. Pagamento online disponível após configurar a conta Mercado Pago.</small></div>{error && <div className="alert alert-error">{error}</div>}{notice && <div className="alert alert-success">{notice}</div>}<form onSubmit={createShop} className="form-stack"><label>Nome da barbearia<input required value={shopNameInput || authShopName} onChange={e => setShopNameInput(e.target.value)} placeholder="Ex.: Barbearia Central" /></label><label>Link personalizado<input required value={shopSlugInput} onChange={e => setShopSlugInput(slugify(e.target.value))} placeholder="barbearia-central" /><small>Seu link será {window.location.origin}/b/{slugify(shopSlugInput || shopNameInput) || 'seu-link'}</small></label><label>WhatsApp da barbearia<input value={shopPhoneInput} onChange={e => setShopPhoneInput(e.target.value)} placeholder="(00) 00000-0000" /></label><button className="btn btn-primary btn-full" disabled={busy} type="submit">{busy ? <LoaderCircle className="spin" /> : <Store size={18} />} Criar minha barbearia</button></form><button className="link-button" onClick={handleSignOut}><LogOut size={15} /> Sair da conta</button></div></main>

  const navItems: { id: Tab; label: string; icon: typeof LayoutDashboard }[] = [
    { id: 'overview', label: 'Visão geral', icon: LayoutDashboard },
    { id: 'subscriptions', label: 'Assinaturas de cortes', icon: CalendarCheck },
    { id: 'appointments', label: 'Agendamentos', icon: CalendarDays },
    { id: 'crm', label: 'Clientes e fidelidade', icon: Users },
    { id: 'recovery', label: 'Repescagem', icon: TrendingUp },
    { id: 'barbers', label: 'Profissionais', icon: Users },
    { id: 'services', label: 'Serviços', icon: Scissors },
    { id: 'products', label: 'Produtos e estoque', icon: Package },
    { id: 'accounting', label: isPaidPlan ? 'Gestão financeira' : 'Faturamento', icon: Wallet },
    { id: 'plan', label: 'Planos', icon: Sparkles },
    { id: 'whatsapp-ai', label: 'IA WhatsApp', icon: QrCode },
    { id: 'notifications', label: 'Notificações', icon: Bell },
    { id: 'hours', label: 'Meus horários', icon: Clock3 },
    { id: 'settings', label: 'Minha barbearia', icon: Settings },
  ]

  return <main className="app-shell"><ChristmasGreeting key={session.user.id} userId={session.user.id}/><aside className={mobileNav ? 'sidebar sidebar-open' : 'sidebar'}><div className="sidebar-brand"><Brand /><button className="icon-button sidebar-close" onClick={() => setMobileNav(false)}><X size={18} /></button></div><div className="sidebar-shop"><div className="shop-avatar">{shop.name.slice(0, 1).toUpperCase()}</div><div><strong>{shop.name}</strong><small>{planNames[currentPlanCode]}{shopPlan?.status==='trialing'&&shopPlan.trial_ends_at?' · '+Math.max(0,Math.ceil((new Date(shopPlan.trial_ends_at).getTime()-Date.now())/86400000))+' dia(s) grátis':''}</small></div></div><nav className="side-nav">{navItems.map(item => <button key={item.id} className={tab === item.id ? 'side-link active' : 'side-link'} onClick={() => { setTab(item.id); setMobileNav(false) }}><item.icon size={18} />{item.label}</button>)}<button type="button" className="side-link ak-guide-menu-link" onClick={() => { setMobileNav(false); setOnboardingOpenToken(token => token + 1) }}><HelpCircle size={18} /> Assistente Kopcode</button></nav><div className="sidebar-bottom"><div className="privacy-note"><ShieldCheck size={17} /><span>Seus dados são separados por barbearia.</span></div><button className="side-link" onClick={handleSignOut}><LogOut size={18} /> Sair da conta</button></div></aside><div className="dashboard-area"><header className="dashboard-header"><PanelTheme key={session.user.id} user={session.user.id}/><button className="icon-button mobile-nav-trigger" onClick={() => setMobileNav(true)}><Menu /></button><div><span className="eyebrow">PAINEL DA BARBEARIA</span><h1>{navItems.find(i => i.id === tab)?.label}</h1></div><div className="header-actions"><button className="btn btn-outline btn-sm" type="button" onClick={()=>setTab('notifications')}><Bell size={15} /> Notificações</button><a className="btn btn-outline btn-sm" href={'/b/' + shop.slug} target="_blank" rel="noreferrer"><ExternalLink size={15} /> Ver agenda</a><button className="btn btn-primary btn-sm" onClick={copyLink}><Share2 size={15} /> Compartilhar link</button><button className="btn btn-outline btn-sm btn-logout" type="button" onClick={handleSignOut} aria-label="Sair da conta" title="Sair da conta"><LogOut size={15} /><span>Sair da conta</span></button></div></header>{error && <div className="alert alert-error dashboard-alert">{error}</div>}{notice && <div className="alert alert-success dashboard-alert"><CheckCircle2 size={16} />{notice}<button onClick={() => setNotice('')}><X size={14} /></button></div>}
    <OwnerReports key={shop.id} shop={shop.id} settings={tab==='accounting'}/>
    {(shopPlan?.status==='trialing'&&planEndDate||shopPlan?.status==='active'&&planEndDate)&&<div className="plan-status-strip"><Sparkles size={16}/><span>{planDaysRemaining===0?`Seu período terminou. Confira os planos para renovar.`:shopPlan?.status==='trialing'?`Seu período grátis termina em ${planDaysRemaining} dia(s).`:`Plano ${planNames[currentPlanCode]} ativo · ${planDaysRemaining} dia(s) restantes.`}</span><button onClick={()=>setTab('plan')}>Ver plano</button></div>}{tab === 'overview' && <section className="content-section"><WeekBrief shop={shop.id} key={shop.id}/><div className="welcome-row"><div><h2>Bem-vindo à {shop.name}! 👋</h2><LiveAvailability slug={shop.slug} compact/><p>Olá, {session.user.user_metadata?.full_name || session.user.email?.split('@')[0]}. Aqui está o resumo da sua barbearia.</p></div><span className="date-chip"><CalendarDays size={16} /> {new Intl.DateTimeFormat('pt-BR', { dateStyle: 'full' }).format(new Date())}</span></div><div className="metric-grid"><article className="metric-card"><div><span>Atendimentos hoje</span><CalendarCheck size={18} /></div><strong>{todayAppointments.length}</strong><small>Agendamentos não cancelados</small></article><article className="metric-card"><div><span>Profissionais ativos</span><Users size={18} /></div><strong>{barbers.filter(b => b.active).length}</strong><small>Na sua equipe</small></article><article className="metric-card"><div><span>Serviços ativos</span><Scissors size={18} /></div><strong>{services.filter(s => s.active).length}</strong><small>Disponíveis para reserva</small></article><article className="metric-card"><div><span>Faturamento concluído</span><Wallet size={18} /></div><strong>{money(revenue)}</strong><small>Somente atendimentos concluídos</small></article><article className="metric-card"><div><span>Assinaturas ativas</span><CalendarCheck size={18}/></div><strong>{cutActiveTotal}</strong><small>Clientes com plano mensal vigente</small></article><article className="metric-card"><div><span>Mensalidades recebidas</span><Wallet size={18}/></div><strong>{money(cutMonthRevenue)}</strong><small>Pagamentos confirmados no mês selecionado</small></article></div><section className="panel business-insights"><div className="panel-title"><div><h3>Indicadores do negócio</h3><p>Resumo atualizado com os dados da agenda.</p></div><TrendingUp/></div><div className="insight-grid"><div><small>Taxa de faltas</small><strong>{noShowRate}%</strong><span>{noShowCount} falta(s) em {trackedAppointments.length} agendamento(s)</span></div><div><small>Serviço mais realizado</small><strong>{topService?.name || '—'}</strong><span>{topService?.total || 0} atendimento(s) concluído(s)</span></div><div><small>Maior faturamento por barbeiro</small><strong>{topBarber?.name || '—'}</strong><span>{money(topBarber?.total || 0)} em serviços concluídos</span></div></div></section><div className="content-grid"><section className="panel appointments-panel"><div className="panel-title"><div><h3>Próximos atendimentos</h3><p>Os próximos horários da agenda</p></div><button className="text-action" onClick={() => setTab('appointments')}>Ver agenda <ArrowRight size={15} /></button></div>{appointments.filter(a => a.status !== 'cancelled' && new Date(a.starts_at).getTime() >= Date.now()).slice(0, 5).map(a => <AppointmentRow key={a.id} a={a} barbers={barbers} services={services} onStatus={updateAppointmentStatus} />)}{appointments.filter(a => a.status !== 'cancelled' && new Date(a.starts_at).getTime() >= Date.now()).length === 0 && <div className="empty-state"><CalendarDays size={26} /><h3>Nenhum atendimento próximo</h3><p>Compartilhe seu link para começar a receber agendamentos.</p><button className="btn btn-outline" onClick={copyLink}><Copy size={15} /> Copiar link</button></div>}</section><section className="panel quick-panel"><div className="panel-title"><div><h3>Comece por aqui</h3><p>Deixe sua agenda pronta</p></div><Sparkles size={18} /></div><button className="quick-action" onClick={() => setTab('services')}><span><Scissors /></span><div><strong>Cadastre seus serviços</strong><small>Preço e duração de cada atendimento</small></div><ArrowRight /></button><button className="quick-action" onClick={() => setTab('barbers')}><span><Users /></span><div><strong>Adicione profissionais</strong><small>Organize sua equipe</small></div><ArrowRight /></button><button className="quick-action" onClick={copyLink}><span><LinkIcon /></span><div><strong>Compartilhe sua agenda</strong><small>Envie o link aos seus clientes</small></div><ArrowRight /></button><div className="share-box"><span>SEU LINK PÚBLICO</span><code>{window.location.host}/b/{shop.slug}</code><button className="btn btn-primary btn-full" onClick={copyLink}><Copy size={15} /> Copiar link de agendamento</button></div></section></div></section>}
    {tab === 'recovery' && <RecoveryDashboard key={shop.id} shopId={shop.id}/>}
    {tab === 'crm' && <section className="content-section"><div className="page-intro"><div><h2>Relacionamento e fidelização</h2><p>Histórico, preferências e frequência dos seus clientes.</p></div></div><Rewards key={shop.id} shop={shop.id} services={services} customers={crmCustomers}><div className="metric-grid"><article className="metric-card"><div><span>Clientes</span><Users size={18}/></div><strong>{crmCustomers.length}</strong><small>Cadastros identificados</small></article><article className="metric-card"><div><span>Recorrentes</span><TrendingUp size={18}/></div><strong>{crmCustomers.filter(c => c.total_visits > 1).length}</strong><small>Mais de uma visita concluída</small></article><article className="metric-card"><div><span>Faltas</span><CalendarDays size={18}/></div><strong>{crmCustomers.reduce((n,c) => n + c.no_show_count, 0)}</strong><small>Registros de no-show</small></article><article className="metric-card"><div><span>Pontos</span><Sparkles size={18}/></div><strong>{crmCustomers.reduce((n,c) => n + c.loyalty_points, 0)}</strong><small>Histórico de atendimentos</small></article></div><section className="panel"><h3>Histórico dos clientes</h3><p className="muted">Edite as observações para guardar preferências, cuidados e detalhes importantes.</p>{crmCustomers.map(c => <div className="manage-row crm-row" key={c.id}><span className="manage-avatar"><Users size={17}/></span><div className="manage-main"><strong>{c.full_name}</strong><small>{c.phone} · {c.total_visits} visita(s) · {c.no_show_count} falta(s)</small><small>Preferências: {c.preferred_services?.join(', ') || 'Ainda sem histórico'}</small><label className="crm-notes">Observações<textarea rows={2} defaultValue={c.notes || ''} placeholder="Ex.: pele sensível; prefere tesoura mais alta no topo..." onBlur={async e => { const value=e.currentTarget.value; if(value!==c.notes){const {error:err}=await supabase.from('crm_customers').update({notes:value,updated_at:new Date().toISOString()}).eq('id',c.id).eq('barbershop_id',shop.id); if(err)setError(friendlyError(err, 'Não foi possível atualizar as observações do cliente.')); else {setCrmCustomers(old=>old.map(x=>x.id===c.id?{...x,notes:value}:x));setNotice('Observações atualizadas.')}}}} /></label></div><div className="crm-points"><Stamps customer={c.id} points={c.loyalty_points}/><a href={'https://wa.me/'+c.phone.replace(/\D/g,'')} target="_blank" rel="noreferrer">WhatsApp</a></div></div>)}{crmCustomers.length===0 && <div className="empty-state"><Users size={28}/><h3>Seus clientes aparecerão aqui</h3><p>Os clientes serão cadastrados automaticamente quando agendarem pelo link público.</p></div>}</section></Rewards></section>}
    {tab === 'subscriptions' && <section className="content-section"><div className="page-intro"><div><span className="eyebrow">OPCIONAL PARA SUA BARBEARIA</span><h2>Assinaturas mensais de cortes</h2><p>Crie planos mensais, receba solicitações e confirme pagamentos feitos presencialmente.</p></div></div>
      <div className="metric-grid"><article className="metric-card"><div><span>Assinaturas ativas</span><CalendarCheck size={18}/></div><strong>{cutActiveTotal}</strong><small>Com validade em andamento</small></article><article className="metric-card"><div><span>Pagamento pendente</span><Clock3 size={18}/></div><strong>{cutMembers.filter(m=>m.status==='pending').length}</strong><small>Aguardando atendimento presencial</small></article><article className="metric-card"><div><span>Recebido no mês</span><Wallet size={18}/></div><strong>{money(cutMonthRevenue)}</strong><small>{cutMonthPaid.length} ativação(ões) no período</small></article></div>
      <div className="content-grid"><section className="panel"><h3>Criar assinatura de cortes</h3><p className="muted">Essa função é opcional. Se você não criar nenhum plano, ela não aparecerá para os clientes.</p><form className="form-stack" onSubmit={createCutPlan}><label>Nome do plano<input required minLength={2} maxLength={100} value={cutPlanName} onChange={e=>setCutPlanName(e.target.value)} placeholder="Ex.: Plano 4 cortes por mês"/></label><label>Descrição (opcional)<textarea rows={2} value={cutPlanDescription} onChange={e=>setCutPlanDescription(e.target.value)} placeholder="Regras e condições do plano"/></label><div className="cut-plan-form-grid"><label>Mensalidade (R$)<input required type="number" min={0} step="0.01" value={cutPlanPrice} onChange={e=>setCutPlanPrice(e.target.value)}/></label><label>Cortes por 30 dias<input required type="number" min={1} max={100} step={1} value={cutPlanLimit} onChange={e=>setCutPlanLimit(e.target.value)}/></label></div><label>Serviço incluído no plano<select required value={cutPlanService} onChange={e=>setCutPlanService(e.target.value)}><option value="">Escolha um serviço de corte</option>{services.filter(s=>s.active).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label><button className="btn btn-primary" disabled={cutBusy}>{cutBusy?'Salvando...':'Criar plano mensal'}</button></form></section>
      <section className="panel"><h3>Seus planos</h3><div className="cut-staff-list">{cutPlans.map(p=><article key={p.id} className="cut-staff-card"><div><strong>{p.name}</strong><p>{money(Number(p.price))} a cada contratação · {p.cuts_per_month} cortes em 30 dias · {services.find(s=>s.id===p.eligible_service_id)?.name||'Serviço não configurado'}</p>{p.description&&<small>{p.description}</small>}</div><button type="button" className="btn btn-outline btn-sm" disabled={cutBusy} onClick={()=>void toggleCutPlan(p)}>{p.active?'Desativar plano':'Ativar plano'}</button></article>)}{!cutPlans.length&&<p className="muted">Nenhum plano criado. A agenda continua funcionando normalmente sem assinaturas.</p>}</div></section></div>
      <section className="panel"><div className="panel-title"><div><h3>Gerenciar assinantes e pagamentos</h3><p>O cliente solicita pelo site e paga em dinheiro, PIX ou cartão na barbearia. A ativação é manual após receber.</p></div><button className="btn btn-outline btn-sm" onClick={()=>shop&&void loadCutStaff(shop.id)}>Atualizar</button></div>{cutMessage&&<p className="cut-staff-message" role="status">{cutMessage}</p>}
      <div className="cut-staff-list">{cutMembers.map(m=><article key={m.id} className="cut-staff-card"><div><strong>{m.client_name}</strong><small>{m.client_phone} · {m.plan_name}</small><small>{money(Number(m.price_paid))} · {({pix:'PIX na barbearia',dinheiro:'Dinheiro',cartao_presencial:'Cartão presencial'} as Record<string,string>)[m.payment_method]||m.payment_method}</small><small>{m.status==='pending'?'Aguardando pagamento':m.status==='active'?'Ativa':m.status==='expired'?'Vencida':'Cancelada'} · {m.used}/{m.cuts_limit} cortes usados {m.ends_at?' · até '+formatDate(m.ends_at):''}</small></div><div className="cut-staff-actions">{m.status==='pending'&&<button className="btn btn-primary btn-sm" type="button" disabled={cutBusy} onClick={()=>void updateCutMembership(m.id,'activate')}><CheckCircle2 size={15}/> Recebi o pagamento / Ativar</button>}{(m.status==='pending'||m.status==='active')&&<button className="btn btn-outline btn-sm" disabled={cutBusy} type="button" onClick={()=>void updateCutMembership(m.id,'cancel')}>Cancelar</button>}</div></article>)}{!cutMembers.length&&<p className="muted">Ainda não há assinaturas solicitadas.</p>}</div>
      <p className="muted">A mensalidade é registrada como receita quando você confirma o pagamento. Cortes cobertos pela assinatura não são faturados novamente como serviços avulsos.</p></section></section>}
    {tab === 'appointments' && <section className="content-section">
      <div className="page-intro agenda-appointment-intro"><div><h2>Agenda de atendimentos</h2><p>Consulte a agenda da equipe e marque um atendimento direto pelo horário.</p></div><button type="button" className="btn btn-primary" onClick={()=>openAdminAppointment()}><Plus size={17}/> Novo agendamento</button></div>
      <div className="agenda-view-switch" role="group" aria-label="Visualização de agendamentos"><button type="button" aria-pressed={agendaMode==='grid'} onClick={()=>setAgendaMode('grid')}><CalendarDays size={17}/> Grade diária</button><button type="button" aria-pressed={agendaMode==='history'} onClick={()=>setAgendaMode('history')}><ReceiptText size={17}/> Histórico e planilha</button></div>
      {agendaMode==='grid' ? <AgendaGrid key={shop.id} date={appointmentDate} today={today()} onDate={setAppointmentDate} config={agendaDayConfig} barbers={barbers} services={services} appointments={dailyAgenda.rows} loading={dailyAgenda.loading} error={dailyAgenda.error} onReload={dailyAgenda.reload} onBook={(barberId,time,serviceId)=>openAdminAppointment({barberId,time,serviceId})} onStatus={updateAppointmentStatus}/> :
      <AgendaFullscreenPanel className="panel appointment-history-panel" label="Histórico e planilha de agendamentos">{fullscreenToggle => <><div className="panel-title"><div><h3>Histórico de agendamentos</h3><p>Pesquise, altere situações e exporte os registros.</p></div><label className="date-filter">Dia<input type="date" disabled={appointmentAllDates} value={appointmentDate} onChange={e=>{if(e.target.value)setAppointmentDate(e.target.value)}}/></label></div>
<div className="appointment-sheet-heading"><div className="appointment-sheet-actions">{fullscreenToggle}<button type="button" className="btn btn-outline btn-sm" onClick={()=>setAppointmentView(appointmentView==='table'?'cards':'table')}>{appointmentView==='table'?'Ver cartões':'Ver planilha'}</button><button type="button" className="btn btn-outline btn-sm" onClick={exportAppointmentsCsv} disabled={!managedAppointments.length}><ReceiptText size={15}/> Exportar CSV</button></div></div>
<div className="appointment-sheet-filters">
  <label className="appointment-sheet-check"><input type="checkbox" checked={appointmentAllDates} onChange={e=>setAppointmentAllDates(e.target.checked)}/> Todos os dias</label>
  <label>Pesquisar cliente ou telefone<input type="search" value={appointmentQuery} placeholder="Nome, telefone, serviço..." onChange={e=>setAppointmentQuery(e.target.value)}/></label>
  <label>Barbeiro<select value={appointmentBarberFilter} onChange={e=>setAppointmentBarberFilter(e.target.value)}><option value="">Todos os profissionais</option>{barbers.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
  <label>Situação<select value={appointmentStatusFilter} onChange={e=>setAppointmentStatusFilter(e.target.value)}><option value="">Todas</option><option value="pending">Pendente</option><option value="confirmed">Confirmado</option><option value="completed">Concluído</option><option value="no_show">Não compareceu</option><option value="cancelled">Cancelado</option></select></label>
  <label>Ordem<select value={appointmentSort} onChange={e=>setAppointmentSort(e.target.value as 'asc'|'desc')}><option value="asc">Mais antigos primeiro</option><option value="desc">Mais recentes primeiro</option></select></label>
</div>
<div className="appointment-sheet-summary"><span><strong>{managedAppointments.length}</strong> registros encontrados</span><span><strong>{managedAppointments.filter(a=>a.status==='completed').length}</strong> concluídos</span><span><strong>{money(managedAppointments.filter(a=>a.status==='completed').reduce((total,a)=>total+Math.max(0,Number(a.price_at_booking??services.find(s=>s.id===a.service_id)?.price??0)-Number(a.discount_amount||0)),0))}</strong> faturamento concluído</span></div>
{appointmentView==='table'?<div className="appointment-sheet-scroll" role="region" aria-label="Planilha de agendamentos" tabIndex={0}><table className="appointment-sheet-table"><thead><tr><th>Data</th><th>Horário</th><th>Cliente</th><th>WhatsApp</th><th>Profissional</th><th>Serviço</th><th>Valor</th><th>Situação / ação</th></tr></thead><tbody>{managedAppointments.map(a=><tr key={a.id}><td>{formatDate(a.starts_at)}</td><td className="appointment-sheet-time">{formatTime(a.starts_at)}</td><td><strong>{a.client_name}</strong>{a.notes&&<small title={a.notes}>{a.notes}</small>}</td><td>{a.client_phone ? <a href={'https://wa.me/55'+a.client_phone.replace(/\D/g,'').replace(/^55/,'')} target="_blank" rel="noopener noreferrer">{a.client_phone}</a> : <span className="muted">Não informado</span>}</td><td>{barbers.find(b=>b.id===a.barber_id)?.name||'—'}</td><td>{services.find(s=>s.id===a.service_id)?.name||'—'}</td><td>{money(Number(a.price_at_booking??services.find(s=>s.id===a.service_id)?.price??0))}</td><td><select aria-label={'Alterar situação de '+a.client_name} value={a.status} disabled={busy||a.status==='completed'||a.status==='cancelled'} onChange={e=>{const status=e.target.value as Appointment['status'];if(status==='cancelled'&&!window.confirm('Cancelar este agendamento?'))return;void updateAppointmentStatus(a,status)}}><option value="pending">Pendente</option><option value="confirmed">Confirmado</option><option value="completed">Concluir / cobrar</option><option value="no_show">Não compareceu</option><option value="cancelled">Cancelado</option></select></td></tr>)}</tbody></table></div>:<div className="appointment-sheet-cards">{managedAppointments.map(a=><AppointmentRow key={a.id} a={a} barbers={barbers} services={services} onStatus={updateAppointmentStatus}/>)}</div>}
{!appointmentAllDates&&(dailyAgenda.loading||dailyAgenda.error)?<div className="agenda-grid-empty" role="status"><strong>{dailyAgenda.loading?'Carregando agendamentos...':dailyAgenda.error}</strong>{dailyAgenda.error&&<button type="button" className="btn btn-outline" onClick={dailyAgenda.reload}>Tentar novamente</button>}</div>:!managedAppointments.length&&<div className="empty-state"><CalendarDays/><h3>Nenhum agendamento encontrado</h3><p>Experimente mudar os filtros ou adicione um novo atendimento.</p></div>}
{appointmentAllDates&&<p className="muted appointment-sheet-note">Histórico conforme os últimos registros carregados no painel. O arquivo CSV contém apenas as linhas filtradas e exibidas.</p>}</>}</AgendaFullscreenPanel>}</section>}
    {adminAppointmentOpen && <div className="completion-modal-backdrop" role="presentation" onMouseDown={event=>{if(event.target===event.currentTarget&&!adminAppointmentBusy)setAdminAppointmentOpen(false)}}>
      <section className="completion-modal barber-appointment-modal" role="dialog" aria-modal="true" aria-labelledby="admin-appointment-title">
        <div className="panel-title"><div><span className="eyebrow">ATENDIMENTO PRESENCIAL</span><h2 id="admin-appointment-title">Novo agendamento</h2><p>Cadastre um cliente que chegou ou solicitou um horário pessoalmente.</p></div><button type="button" className="icon-button" disabled={adminAppointmentBusy} aria-label="Fechar" onClick={()=>setAdminAppointmentOpen(false)}><X size={18}/></button></div>
        <form className="form-stack barber-appointment-form" onSubmit={saveAdminAppointment}>
          {adminAppointmentError&&<div className="alert alert-error" role="alert">{adminAppointmentError}</div>}
          {adminAppointmentTime&&<div className="agenda-form-summary"><CalendarCheck size={18}/><span>{formatDate(adminAppointmentDate+'T12:00:00-03:00')} às <strong>{adminAppointmentTime}</strong> · {barbers.find(b=>b.id===adminAppointmentBarber)?.name||'Profissional'}</span></div>}
          {cutMembers.filter(m=>m.status==='active'&&m.used<m.cuts_limit&&m.ends_at&&new Date(m.ends_at).getTime()>Date.now()).length>0&&<label>Usar assinatura ativa (opcional)<select value={adminCutMembership} onChange={e=>{const id=e.target.value;setAdminCutMembership(id);setAdminSelectedCustomer('');const member=cutMembers.find(m=>m.id===id);if(member){setAdminAppointmentName(member.client_name);setAdminAppointmentPhone(nationalPhone(member.client_phone||''));setAdminAppointmentService(cutPlans.find(p=>p.id===member.plan_id)?.eligible_service_id||'')}}}><option value="">Atendimento avulso</option>{cutMembers.filter(m=>m.status==='active'&&m.used<m.cuts_limit&&m.ends_at&&new Date(m.ends_at).getTime()>Date.now()).map(m=><option key={m.id} value={m.id}>{m.client_name} · {m.plan_name} · {m.cuts_limit-m.used} corte(s) restante(s)</option>)}</select><small>Os cortes da assinatura não geram nova cobrança. O sistema desconta uma vaga do plano.</small></label>}
          <CustomerNameSearch name={adminAppointmentName} selectedId={adminSelectedCustomer} customers={crmCustomers} shopId={shop.id} onName={name=>{if(adminSelectedCustomer||adminCutMembership)setAdminAppointmentPhone('');setAdminSelectedCustomer('');setAdminCutMembership('');setAdminAppointmentName(name)}} onSelect={customer=>{setAdminCutMembership('');setAdminSelectedCustomer(customer.id);setAdminAppointmentName(customer.full_name);setAdminAppointmentPhone(nationalPhone(customer.phone||''))}}/>
          <label>WhatsApp com DDD (opcional)<input type="tel" inputMode="tel" value={adminAppointmentPhone} onChange={event=>setAdminAppointmentPhone(event.target.value)} placeholder="(54) 99999-9999"/></label>
          <label>Profissional<select required value={adminAppointmentBarber} onChange={event=>setAdminAppointmentBarber(event.target.value)}><option value="">Selecione o barbeiro</option>{barbers.filter(barber=>barber.active).map(barber=><option key={barber.id} value={barber.id}>{barber.name}</option>)}</select></label>
          <label>Serviço<select required value={adminAppointmentService} onChange={event=>setAdminAppointmentService(event.target.value)}><option value="">Selecione o serviço</option>{services.filter(service=>service.active).map(service=><option key={service.id} value={service.id}>{service.name} · {service.duration_minutes} min · {money(service.price)}</option>)}</select></label>
          <div className="barber-appointment-datetime"><label>Data<input required type="date" min={today()} value={adminAppointmentDate} onChange={event=>{if(event.target.value)setAdminAppointmentDate(event.target.value)}}/></label><label>Horário<input required type="time" step="60" value={adminAppointmentTime} onChange={event=>setAdminAppointmentTime(event.target.value)}/></label></div>
          <label>Observações (opcional)<textarea rows={2} maxLength={500} value={adminAppointmentNotes} onChange={event=>setAdminAppointmentNotes(event.target.value)} placeholder="Recado ou preferência do cliente"/></label>
          <p className="muted">O agendamento será confirmado automaticamente e aparecerá na agenda do barbeiro. O sistema impede horários ocupados e fora do expediente.</p>
          <div className="completion-actions"><button type="button" className="btn btn-outline" disabled={adminAppointmentBusy} onClick={()=>setAdminAppointmentOpen(false)}>Cancelar</button><button type="submit" className="btn btn-primary" disabled={adminAppointmentBusy||!barbers.some(b=>b.active)||!services.some(service=>service.active)}>{adminAppointmentBusy?<LoaderCircle size={16} className="spin"/>:<CheckCircle2 size={16}/>} {adminAppointmentBusy?'Salvando...':'Confirmar agendamento'}</button></div>
        </form>
      </section>
    </div>}
    {tab === 'barbers' && <section className="content-section"><div className="page-intro"><div><h2>Profissionais</h2><p>Cadastre a equipe, defina a comissão individual e acompanhe o valor calculado sobre os serviços concluídos no mês selecionado em Contabilidade.</p></div></div><section className="panel"><h3>Adicionar profissional</h3><form className="inline-form barber-create-form" onSubmit={addBarber}><input required value={newBarberName} onChange={e => setNewBarberName(e.target.value)} placeholder="Nome do profissional" /><label>Comissão (%)<input aria-label="Comissão do novo profissional" type="number" min="0" max="100" step="0.5" value={newBarberCommission} onChange={e => setNewBarberCommission(e.target.value)} /></label><button className="btn btn-primary" disabled={busy}><Plus size={16} /> Adicionar</button></form><div className="manage-list">{barbers.map(b => { const completed = appointments.filter(a => a.status === 'completed' && a.barber_id === b.id && localDate(new Date(a.starts_at)).slice(0, 7) === accountingMonth); const base = completed.reduce((sum, a) => sum + Math.max(0, Number(a.price_at_booking ?? services.find(s => s.id === a.service_id)?.price ?? 0) - Number(a.discount_amount || 0)), 0); const commission = base * Number(b.commission_percent || 0) / 100; return <div className="manage-row barber-commission-row" key={b.id}><span className="manage-avatar">{b.photo_url ? <img className="mini-photo" src={b.photo_url} alt={b.name} /> : <Scissors size={17} />}</span><div className="manage-main"><strong>{b.name}</strong><small>{b.active ? 'Visível na agenda pública' : 'Inativo — não recebe reservas'}</small><small>Serviços concluídos: {money(base)} · Comissão calculada: {money(commission)}</small><label className="photo-upload"><ImagePlus size={14} /> {b.photo_url ? 'Trocar foto' : 'Adicionar foto'}<input type="file" accept="image/*" onChange={e => { void updateProfilePhoto('barbers', b, e.target.files?.[0]); e.currentTarget.value = '' }} /></label></div><div className="barber-commission-control"><label>Comissão (%)<input aria-label={'Comissão de ' + b.name} type="number" min="0" max="100" step="0.5" defaultValue={b.commission_percent ?? 0} onBlur={e => { if (Number(e.currentTarget.value) !== Number(b.commission_percent || 0)) void saveCommission(b, e.currentTarget.value) }} /></label><strong>{Number(b.commission_percent || 0)}% = {money(commission)}</strong><small>Sobre {money(base)} em serviços</small>{b.user_id ? <small className="status-pill status-completed">Login individual criado</small> : <form className="form-stack" onSubmit={e => createBarberAccess(e, b)}><label>E-mail de acesso<input type="email" required value={barberEmail} onChange={e => setBarberEmail(e.target.value)} placeholder="profissional@email.com" /></label><label>Senha inicial<input type="password" required minLength={8} value={barberPassword} onChange={e => setBarberPassword(e.target.value)} placeholder="Mínimo de 8 caracteres" /></label><button className="btn btn-outline btn-sm" disabled={busy}><ShieldCheck size={14} /> Criar acesso do barbeiro</button></form>}</div><button className={b.active ? 'btn btn-outline btn-sm' : 'btn btn-primary btn-sm'} onClick={() => toggleActive('barbers', b)}>{b.active ? 'Desativar' : 'Ativar'}</button></div>})}{barbers.length === 0 && <div className="empty-state"><Users size={28} /><p>Nenhum profissional cadastrado ainda.</p></div>}</div>{barberLoginLink && <div className="alert alert-success">Link do painel do profissional: <a href={barberLoginLink}>{barberLoginLink}</a></div>}</section></section>}
    {tab === 'services' && <section className="content-section"><div className="page-intro"><div><h2>Serviços e preços</h2><p>Defina o que seus clientes podem reservar.</p></div></div><section className="panel"><h3>Adicionar serviço</h3><form className="service-form" onSubmit={addService}><label>Nome do serviço<input required value={newServiceName} onChange={e => setNewServiceName(e.target.value)} placeholder="Ex.: Corte tradicional" /></label><label>Preço (R$)<input required type="number" min="0" step="0.01" value={newServicePrice} onChange={e => setNewServicePrice(e.target.value)} /></label><label>Duração<select value={newServiceDuration} onChange={e => setNewServiceDuration(e.target.value)}>{[10,15,20,30,40,45,60,75,90,120].map(n => <option key={n} value={n}>{n} minutos</option>)}</select></label><button className="btn btn-primary" disabled={busy}><Plus size={16} /> Cadastrar serviço</button></form><div className="manage-list">{services.map(s => <div className="manage-row" key={s.id}><span className="manage-avatar">{s.photo_url ? <img className="mini-photo" src={s.photo_url} alt={s.name} /> : <Scissors size={17} />}</span><div className="manage-main"><strong>{s.name}</strong><small>{s.duration_minutes} minutos · {money(s.price)} · {s.active ? 'Ativo' : 'Inativo'}</small><label className="photo-upload"><ImagePlus size={14} /> {s.photo_url ? 'Trocar foto' : 'Adicionar foto'}<input type="file" accept="image/*" onChange={e => { void updateProfilePhoto('services', s, e.target.files?.[0]); e.currentTarget.value = '' }} /></label></div><button className={s.active ? 'btn btn-outline btn-sm' : 'btn btn-primary btn-sm'} onClick={() => toggleActive('services', s)}>{s.active ? 'Desativar' : 'Ativar'}</button></div>)}{services.length === 0 && <div className="empty-state"><Scissors size={28} /><p>Nenhum serviço cadastrado ainda.</p></div>}</div></section></section>}
    {tab === 'products' && <section className="content-section"><div className="page-intro"><div><h2>Produtos e estoque</h2><p>Organize categorias, cadastre produtos e registre vendas com baixa automática do estoque.</p></div>{lowStockProducts.length > 0 ? <span className="date-chip"><Package size={16} /> {lowStockProducts.length} produto(s) com estoque baixo</span> : <span className="date-chip"><Package size={16} /> {products.length} produto(s) cadastrados</span>}</div><div className="content-grid"><section className="panel"><h3>Nova categoria</h3><form className="inline-form" onSubmit={addCategory}><input required value={newCategoryName} onChange={e => setNewCategoryName(e.target.value)} placeholder="Ex.: Pomadas, shampoos, bebidas" /><button className="btn btn-primary" disabled={busy}><Plus size={16} /> Criar</button></form><div className="manage-list">{productCategories.map(category => <div className="manage-row" key={category.id}><span className="manage-avatar"><Tags size={17} /></span><div className="manage-main"><strong>{category.name}</strong><small>{products.filter(p => p.category_id === category.id).length} produto(s)</small></div></div>)}</div></section><section className="panel"><h3>Cadastrar produto</h3><form className="form-stack" onSubmit={addProduct}><label>Nome do produto<input required value={newProductName} onChange={e => setNewProductName(e.target.value)} placeholder="Ex.: Pomada modeladora" /></label><label>Categoria<select value={newProductCategory} onChange={e => setNewProductCategory(e.target.value)}><option value="">Sem categoria</option>{productCategories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label><div className="service-form"><label>Preço de venda<input type="number" min="0" step="0.01" value={newProductPrice} onChange={e => setNewProductPrice(e.target.value)} /></label><label>Custo<input type="number" min="0" step="0.01" value={newProductCost} onChange={e => setNewProductCost(e.target.value)} /></label><label>Estoque inicial<input type="number" min="0" step="1" value={newProductStock} onChange={e => setNewProductStock(e.target.value)} /></label><label>Alerta de estoque baixo<input type="number" min="0" step="1" value={newProductMinStock} onChange={e => setNewProductMinStock(e.target.value)} /></label></div><button className="btn btn-primary" disabled={busy}><Plus size={16} /> Salvar produto</button></form></section></div><section className="panel"><div className="panel-title"><div><h3>Produtos cadastrados</h3><p>Itens com estoque baixo aparecem destacados.</p></div><Package /></div><div className="manage-list">{products.map(p => <div className="manage-row" key={p.id}><span className="manage-avatar"><Package size={17} /></span><div className="manage-main"><strong>{p.name}</strong><small>{productCategories.find(c => c.id === p.category_id)?.name || 'Sem categoria'} · {money(p.price)} · Custo {money(p.cost_price)}</small></div><label className="stock-field">Estoque<input aria-label={'Estoque de ' + p.name} type="number" min="0" step="1" defaultValue={p.stock_quantity} onBlur={e => { if (Number(e.currentTarget.value) !== p.stock_quantity) void saveProductStock(p, e.currentTarget.value) }} /></label><span className={p.stock_quantity <= p.min_stock ? 'status-pill status-pending' : 'status-pill status-completed'}>{p.stock_quantity <= p.min_stock ? 'Estoque baixo' : 'Em estoque'}</span></div>)}{products.length === 0 && <div className="empty-state"><Package size={28} /><p>Cadastre sua primeira categoria e produto.</p></div>}</div></section><section className="panel"><h3>Registrar venda de produto</h3><form className="service-form" onSubmit={registerSale}><label>Produto<select required value={saleProductId} onChange={e => setSaleProductId(e.target.value)}><option value="">Selecione</option>{products.filter(p => p.active && p.stock_quantity > 0).map(p => <option key={p.id} value={p.id}>{p.name} · {money(p.price)} · estoque {p.stock_quantity}</option>)}</select></label><label>Quantidade<input type="number" min="1" step="1" value={saleQuantity} onChange={e => setSaleQuantity(e.target.value)} /></label><button className="btn btn-primary" disabled={busy || !saleProductId}><ReceiptText size={16} /> Registrar venda</button></form></section></section>}
    {tab === 'accounting' && <section className="content-section"><div className="page-intro"><div><h2>{isPaidPlan?'Gestão financeira':'Faturamento'}</h2><p>{isPaidPlan?'Análise de receitas, custos, despesas, comissões e lucro.':'Acompanhe o faturamento dos atendimentos concluídos. O controle de custos e despesas começa no Intermediário.'}</p></div><label className="date-filter">Competência<input type="month" value={accountingMonth} onChange={e=>setAccountingMonth(e.target.value)}/></label></div><WeekBrief shop={shop.id} key={shop.id}/><div className="ak-month"><div>Faturamento do mês<strong>{money(serviceRevenue+productRevenue+cutMonthRevenue)}</strong></div><div>Atendimentos concluídos<strong>{monthAppointments.length}</strong></div>{isPaidPlan&&<div>Resultado estimado<strong>{money(estimatedProfit)}</strong></div>}</div><details className="ak-breakdown"><summary>Detalhar receitas e custos do mês</summary><div className="metric-grid"><article className="metric-card"><div><span>Serviços concluídos</span><CalendarCheck size={18}/></div><strong>{money(serviceRevenue)}</strong><small>{monthAppointments.length} atendimento(s)</small></article><article className="metric-card"><div><span>Venda de produtos</span><Package size={18}/></div><strong>{money(productRevenue)}</strong><small>{monthSales.length} venda(s)</small></article><article className="metric-card"><div><span>Assinaturas recebidas</span><CalendarCheck size={18}/></div><strong>{money(cutMonthRevenue)}</strong><small>{cutMonthPaid.length} mensalidade(s) confirmada(s)</small></article><article className="metric-card"><div><span>Assinaturas vigentes</span><Users size={18}/></div><strong>{cutActiveTotal}</strong><small>Planos ativos neste momento</small></article>{isPaidPlan&&<><article className="metric-card"><div><span>Comissões</span><Users size={18}/></div><strong>{money(commissionTotal)}</strong><small>Calculadas por profissional</small></article><article className="metric-card"><div><span>Despesas</span><TrendingUp size={18}/></div><strong>{money(expenseTotal)}</strong><small>Custos de produtos: {money(productCostTotal)}</small></article></>}</div></details>{isPaidPlan?<><div className="finance-chart-grid"><section className="panel"><h3>Receitas x despesas</h3><p className="muted">Comparativo da competência selecionada.</p><div className="finance-bars"><div><span>Faturamento</span><div className="finance-bar-track"><i style={{width:`${Math.min(100,(serviceRevenue+productRevenue+cutMonthRevenue)/Math.max(1,serviceRevenue+productRevenue+cutMonthRevenue,expenseTotal+productCostTotal+commissionTotal)*100)}%`}}/></div><strong>{money(serviceRevenue+productRevenue+cutMonthRevenue)}</strong></div><div><span>Despesas, custos e comissões</span><div className="finance-bar-track expense"><i style={{width:`${Math.min(100,(expenseTotal+productCostTotal+commissionTotal)/Math.max(1,serviceRevenue+productRevenue+cutMonthRevenue,expenseTotal+productCostTotal+commissionTotal)*100)}%`}}/></div><strong>{money(expenseTotal+productCostTotal+commissionTotal)}</strong></div></div></section><section className="panel profit-panel"><span className="eyebrow">LUCRO ESTIMADO</span><strong>{money(estimatedProfit)}</strong><p>{estimatedProfit>=0?'Resultado positivo nesta competência.':'Atenção: os custos superaram as receitas.'}</p><small>Receitas menos despesas, custo dos produtos e comissões.</small></section></div><section className="panel"><div className="panel-title"><div><h3>Indicadores e oportunidades</h3><p>Dados para orientar decisões e melhorar a rentabilidade.</p></div><TrendingUp/></div><div className="appointment-report-grid"><div><small>Serviço mais realizado</small><strong>{topService?.name||'—'}</strong><span>{topService?.total||0} conclusão(ões) no histórico</span></div><div><small>Ticket médio</small><strong>{money(monthAppointments.length?serviceRevenue/monthAppointments.length:0)}</strong><span>Valor líquido por atendimento</span></div><div><small>Ritmo de atendimentos</small><strong>{morningCompleted} manhã · {afternoonCompleted} tarde</strong><span>Concluídos nesta competência</span></div></div><p className="finance-advice">{topService?.name? `O serviço ${topService.name} é o mais realizado. Destaque-o na agenda e nas divulgações.`:'Registre mais atendimentos para identificar os serviços de maior procura.'} {estimatedProfit<0?'Revise despesas recorrentes e custos de materiais para recuperar a margem.':'Acompanhe os custos fixos e incentive a venda de produtos com boa margem.'}</p><div className="expense-breakdown"><h4>Despesas por categoria</h4>{expenseBreakdown.map(item=><div className="expense-category-row" key={item.category}><span>{item.category}</span><div className="finance-bar-track expense"><i style={{width:`${Math.min(100,item.amount/Math.max(1,expenseTotal)*100)}%`}}/></div><strong>{money(item.amount)}</strong></div>)}{expenseBreakdown.length===0&&<p className="muted">Registre despesas para visualizar a distribuição dos gastos.</p>}</div></section><section className="panel"><div className="panel-title"><div><h3>Equipe e comissões</h3><p>Valores calculados sobre os serviços concluídos.</p></div><Users/></div><div className="manage-list">{barbers.map(b=>{const total=monthAppointments.filter(a=>a.barber_id===b.id).reduce((sum,a)=>sum+Math.max(0,Number(a.price_at_booking??services.find(s=>s.id===a.service_id)?.price??0)-Number(a.discount_amount||0)),0);const commission=total*Number(b.commission_percent||0)/100;return <div className="manage-row" key={b.id}><span className="manage-avatar"><Users size={17}/></span><div className="manage-main"><strong>{b.name}</strong><small>Faturamento: {money(total)} · Comissão: {money(commission)}</small></div><label className="commission-field">Comissão %<input type="number" min="0" max="100" step="0.5" defaultValue={b.commission_percent||0} onBlur={e=>{if(Number(e.currentTarget.value)!==Number(b.commission_percent||0))void saveCommission(b,e.currentTarget.value)}}/></label></div>})}</div></section><div className="content-grid accounting-lower"><section className="panel"><h3>Registrar despesa</h3><form className="form-stack" onSubmit={addExpense}><label>Descrição<input required value={expenseDescription} onChange={e=>setExpenseDescription(e.target.value)} placeholder="Ex.: aluguel, energia, materiais"/></label><div className="service-form"><label>Categoria<select value={expenseCategory} onChange={e=>setExpenseCategory(e.target.value)}>{['Geral','Aluguel','Água e energia','Produtos e materiais','Salários e comissões','Marketing','Manutenção','Impostos','Outros'].map(v=><option key={v}>{v}</option>)}</select></label><label>Valor<input required type="number" min="0.01" step="0.01" value={expenseAmount} onChange={e=>setExpenseAmount(e.target.value)}/></label><label>Data<input type="date" value={expenseDate} onChange={e=>setExpenseDate(e.target.value)}/></label></div><button className="btn btn-primary" disabled={busy}><Plus size={16}/> Lançar despesa</button></form></section><section className="panel"><h3>Despesas da competência</h3><div className="manage-list">{monthExpenses.map(e=><div className="manage-row" key={e.id}><span className="manage-avatar"><ReceiptText size={17}/></span><div className="manage-main"><strong>{e.description}</strong><small>{e.category} · {formatDate(e.expense_date+'T12:00:00-03:00')}</small></div><strong>{money(e.amount)}</strong></div>)}{monthExpenses.length===0&&<p className="muted">Nenhuma despesa lançada nesta competência.</p>}</div></section></div></>:<section className="panel plan-locked-panel"><Sparkles/><div><h3>Gestão financeira completa</h3><p>Despesas, custos, comissões, gráficos de lucro e recomendações estão disponíveis a partir do Premium.</p></div><button className="btn btn-primary" onClick={()=>showUpgradeOffer('Gestão financeira completa','Controle despesas, custos, comissões e lucro a partir do Intermediário.')}>Conhecer Intermediário</button></section>}<section className="panel"><h3>Vendas recentes de produtos</h3><div className="manage-list">{monthSales.map(s=><div className="manage-row" key={s.id}><span className="manage-avatar"><Package size={17}/></span><div className="manage-main"><strong>{s.product_name}</strong><small>{s.quantity} unidade(s) · {formatDate(s.created_at)}</small></div><strong>{money(s.total)}</strong></div>)}{monthSales.length===0&&<p className="muted">Nenhuma venda neste mês.</p>}</div></section></section>}{tab === 'plan' && <section className="content-section"><div className="page-intro"><div><h2>Planos da plataforma</h2><p>Acompanhe o plano ativo, o prazo e os limites mensais da sua barbearia.</p></div></div><div className="trial-banner"><Sparkles/><div><strong>{shopPlan?.status==='trialing'?`Teste grátis · ${planNames[currentPlanCode]}`:`Plano atual · ${planNames[currentPlanCode]}`}</strong><p>{shopPlan?.status==='trialing'&&planEndDate?`Restam ${planDaysRemaining} dia(s) grátis. Seu teste termina em ${new Date(planEndDate).toLocaleString('pt-BR')}.`:shopPlan?.status==='active'&&planEndDate&&planDaysRemaining===0?'O período contratado terminou. Confira as opções de renovação.':shopPlan?.status==='active'&&planEndDate?`Assinatura ativa · restam ${planDaysRemaining} dia(s), até ${new Date(planEndDate).toLocaleDateString('pt-BR')}.`:shopPlan?.status==='active'?'Sua assinatura está ativa. O período contratado ainda não foi informado.':`Status da assinatura: ${shopPlan?.status||'não informado'}.`}</p><small>Profissionais ativos: {barbers.filter(b=>b.active).length}/{currentPlanLimit.barbers===Infinity?'ilimitado':currentPlanLimit.barbers} · Alterações de nome/foto: {monthlyIdentityChanges}/{currentPlanLimit.identityChanges} neste mês.</small></div></div><div className="plan-grid"><article className="plan-card"><span className="eyebrow">PARA COMEÇAR</span><h3>Inicial</h3><strong>R$ 39,90 / 30 dias</strong><p>Até 2 profissionais</p><ul><li>Agenda online e faturamento básico</li><li>Serviços, produtos e estoque</li><li>CRM e fidelidade</li><li>2 alterações de nome/foto por mês</li><li>Teste grátis inicial de 14 dias</li></ul><span className="plan-current">{currentPlanCode==='inicio'?'Seu plano atual':'Plano de entrada'}</span><button type="button" className="btn btn-primary btn-full" disabled={paymentBusy} onClick={()=>void startPlanCheckout('inicio')}>{paymentBusy?'Aguarde...':'Pagar R$ 39,90 pelo Mercado Pago'}</button></article><article className="plan-card plan-featured"><span className="eyebrow">CRESCIMENTO</span><h3>Intermediário</h3><strong>R$ 49,90 / 30 dias</strong><p>Até 4 profissionais</p><ul><li>Tudo do Inicial</li><li>Controle financeiro, despesas e lucro</li><li>Gráficos e análise de rentabilidade</li><li>4 alterações de nome/foto por mês</li><li>Relatórios e comissões detalhadas</li></ul><span className="plan-current">{currentPlanCode==='premium'?'Seu plano atual':'Upgrade disponível'}</span><button type="button" className="btn btn-primary btn-full" disabled={paymentBusy} onClick={()=>void startPlanCheckout('premium')}>{paymentBusy?'Aguarde...':'Pagar R$ 49,90 pelo Mercado Pago'}</button></article><article className="plan-card"><span className="eyebrow">OPERAÇÃO COMPLETA</span><h3>Premium</h3><strong>R$ 59,90 / 30 dias</strong><p>Profissionais ilimitados</p><ul><li>Tudo do Intermediário</li><li>Gestão avançada e relatórios completos</li><li>4 alterações de nome/foto por mês</li><li>Recursos avançados e suporte prioritário</li></ul><span className="plan-current">{currentPlanCode==='definitivo'?'Seu plano atual':'Upgrade disponível'}</span><button type="button" className="btn btn-primary btn-full" disabled={paymentBusy} onClick={()=>void startPlanCheckout('definitivo')}>{paymentBusy?'Aguarde...':'Pagar R$ 59,90 pelo Mercado Pago'}</button></article></div><div className="panel" style={{marginTop:18}}>
  <h3>Pagamento seguro pelo Mercado Pago</h3>
  <p className="muted">Escolha o plano para pagar por PIX ou cartão no checkout do Mercado Pago. Cada pagamento aprovado libera 30 dias. Não há renovação automática nesta modalidade.</p>
  {paymentOrder&&<div className="payment-check-panel">
    <p><strong>Último pedido:</strong> {paymentOrder.slice(0,8)}… · {paymentStatus==='approved'?'Aprovado':paymentStatus==='pending'?'Aguardando confirmação':paymentStatus||'Em processamento'}</p>
    <button type="button" className="btn btn-outline" disabled={paymentBusy} onClick={()=>void checkPlanPayment()}>{paymentBusy?'Consultando...':'Verificar pagamento'}</button>
  </div>}
  <p className="muted">A liberação do plano depende da confirmação oficial do Mercado Pago, não do retorno para esta página.</p>
</div></section>}{tab === 'whatsapp-ai' && <section className="content-section">
  <div className="page-intro"><div><span className="eyebrow">AUTOMAÇÃO DE ATENDIMENTO</span><h2>IA WhatsApp</h2><p>Conecte o número da sua barbearia e acompanhe a sessão da atendente virtual.</p></div></div>
  <section className="panel settings-panel">
    <div className="ai-guide-intro"><div className="ai-guide-icon"><QrCode size={25}/></div><div><h3>Conectar WhatsApp à IA</h3><p>Escolha QR Code ou código pelo número. Esta área é exclusiva da conexão do WhatsApp e não controla notificações push do aplicativo.</p></div></div>
    <div className="settings-share whatsapp-connect-panel">
  <h3>Conectar WhatsApp da barbearia</h3>
  <p>Use um único número para esta barbearia. Escolha a forma de conectar e autorize pelo WhatsApp do celular.</p>
  <div className="whatsapp-connect-methods" role="group" aria-label="Método de conexão do WhatsApp">
    <button type="button" className={whatsappMethod === 'qr' ? 'active' : ''} aria-pressed={whatsappMethod === 'qr'} disabled={whatsappBusy} onClick={() => { setWhatsappMethod('qr'); setWhatsappQr(''); setWhatsappPairingCode('') }}>QR Code</button>
    <button type="button" className={whatsappMethod === 'pairing' ? 'active' : ''} aria-pressed={whatsappMethod === 'pairing'} disabled={whatsappBusy} onClick={() => { setWhatsappMethod('pairing'); setWhatsappQr(''); setWhatsappPairingCode('') }}>Código pelo número</button>
  </div>
  {whatsappMethod === 'pairing' && <label className="whatsapp-phone-field">
    WhatsApp com DDD
    <input type="tel" inputMode="tel" autoComplete="tel" placeholder="Ex.: (54) 99999-9999" value={whatsappPhone} onChange={e => setWhatsappPhone(e.target.value)} maxLength={22} disabled={whatsappBusy} />
    <small>Use o número que está ativo no celular da barbearia.</small>
  </label>}
  <div className="whatsapp-connect-actions">
    <button className="btn btn-primary" type="button" onClick={() => void connectWhatsApp(whatsappMethod)} disabled={whatsappBusy}>
      {whatsappBusy ? <LoaderCircle className="spin" size={16} /> : <LinkIcon size={16} />}
      {whatsappBusy ? 'Aguarde...' : whatsappMethod === 'pairing' ? 'Gerar código' : 'Gerar QR Code'}
    </button>
    <button className="btn btn-outline" type="button" onClick={() => void connectWhatsApp('status')} disabled={whatsappBusy}>
      Verificar conexão
    </button>
  </div>
  <section className="whatsapp-connect-tutorial" aria-label="Tutorial de conexão do WhatsApp">
    <div className="whatsapp-tutorial-heading">
      <span className="whatsapp-tutorial-eyebrow">PASSO A PASSO</span>
      <h4>Como conectar seu WhatsApp {whatsappMethod === 'pairing' ? 'com código' : 'com QR Code'}</h4>
      <p>Faça os passos no celular que já usa o WhatsApp da barbearia.</p>
    </div>
    <ol className="whatsapp-tutorial-steps">
      <li><span className="whatsapp-tutorial-number" aria-hidden="true">1</span><div>
        <strong>Prepare a conexão no AgendaKopcode</strong>
        <p>{whatsappMethod === 'pairing'
          ? 'Digite o número com DDD no campo acima e clique em Gerar código. Um código de 8 caracteres aparecerá nesta tela.'
          : 'Clique em Gerar QR Code. O código aparecerá nesta tela para ser lido pelo celular.'}</p>
      </div></li>
      <li><span className="whatsapp-tutorial-number" aria-hidden="true">2</span><div>
        <strong>Abra os aparelhos conectados no celular</strong>
        <div className="whatsapp-tutorial-platforms">
          <p><b>Android:</b> WhatsApp → menu <b>⋮</b> (três pontinhos) → <b>Aparelhos conectados</b>.</p>
          <p><b>iPhone:</b> WhatsApp → <b>Configurações / Ajustes</b> → <b>Aparelhos conectados</b>.</p>
        </div>
      </div></li>
      <li><span className="whatsapp-tutorial-number" aria-hidden="true">3</span><div>
        <strong>Toque em Conectar aparelho</strong>
        <p>Se solicitado, confirme com sua digital, Face ID ou senha do celular.</p>
      </div></li>
      <li><span className="whatsapp-tutorial-number" aria-hidden="true">4</span><div>
        <strong>{whatsappMethod === 'pairing' ? 'Digite o código de conexão' : 'Leia o QR Code'}</strong>
        <p>{whatsappMethod === 'pairing'
          ? 'Na tela da câmera, procure Conectar com número de telefone (ou opção semelhante). Toque nela e digite o código de 8 caracteres mostrado no AgendaKopcode. Se o WhatsApp mostrar uma notificação para inserir o código, siga as instruções da notificação.'
          : 'A câmera do WhatsApp será aberta. Aponte para o QR Code exibido no AgendaKopcode. Se estiver usando o sistema no mesmo celular, abra o QR Code em um computador ou escolha Código pelo número.'}</p>
      </div></li>
      <li><span className="whatsapp-tutorial-number" aria-hidden="true">5</span><div>
        <strong>Confirme que conectou</strong>
        <p>Volte ao AgendaKopcode, clique em <b>Verificar conexão</b> e confira se o novo aparelho aparece na lista de Aparelhos conectados do WhatsApp.</p>
      </div></li>
    </ol>
    <div className="whatsapp-tutorial-help">
      <ShieldCheck size={16} aria-hidden="true" />
      <p>{whatsappMethod === 'pairing'
        ? 'Esse código vincula um aparelho; não é o código SMS de login do WhatsApp. Se o código for recusado ou expirar, gere outro ou tente pelo QR Code.'
        : 'O WhatsApp precisa estar ativo no celular principal. Se o QR Code expirar, gere um novo. Não é necessário informar código SMS de login.'}</p>
    </div>
    <a className="whatsapp-tutorial-official-link" href={whatsappMethod === 'pairing'
      ? 'https://faq.whatsapp.com/1324084875126592/'
      : 'https://faq.whatsapp.com/1317564962315842/'} target="_blank" rel="noopener noreferrer">
      Ajuda oficial do WhatsApp <ExternalLink size={13} aria-hidden="true" />
    </a>
  </section>
  {whatsappConnected && <div className="whatsapp-connected" role="status"><CheckCircle2 size={17} /> Sessão ativa na Evolution{whatsappLinkedMasked ? ' · ' + whatsappLinkedMasked : ''}. Confira em Aparelhos conectados no celular.</div>}
  {whatsappMethod === 'pairing' && whatsappPairingCode && !whatsappConnected && <div className="whatsapp-pairing-panel">
    <h4>Seu código de conexão</h4>
    <strong className="whatsapp-pairing-code" aria-label={'Código ' + whatsappPairingCode}>{whatsappPairingCode.slice(0, 4)}-{whatsappPairingCode.slice(4)}</strong>
    <button className="btn btn-outline btn-sm" type="button" onClick={() => void copyPairingCode()}><Copy size={14} /> Copiar código</button>
    <p>Use este código no passo 4 do tutorial acima e depois clique em Verificar conexão.</p>
    <small>O código pode expirar. Se o WhatsApp disser que não foi possível vincular o aparelho, não significa que a digitação esteja errada.</small>
    <div className="whatsapp-pairing-troubleshooting" role="status">
      <strong>Conexão ainda não confirmada</strong>
      <p>Estado da Evolution: <b>{whatsappConnectionState || 'verificando...'}</b>. A tela verifica automaticamente a cada 7 segundos. Só considera conectado quando a Evolution informa sessão ativa para o mesmo número.</p>
      <p>Na Evolution API 2.3.7 existe um erro conhecido: o código é gerado, mas o WhatsApp pode recusá-lo. Se isso acontecer, experimente a aba <b>QR Code</b>. Se o QR Code também falhar, a instalação da Evolution/Baileys precisa ser avaliada e atualizada com backup, sem apagar instâncias ativas.</p>
      <small>{whatsappPairingGeneratedAt ? 'Código solicitado nesta sessão. Gere outro se expirar, ou tente o QR Code.' : ''}</small>
      <a href="https://github.com/evolution-foundation/evolution-api/issues/2696" target="_blank" rel="noopener noreferrer">Ver problema documentado da Evolution <ExternalLink size={13}/></a>
    </div>
  </div>}
  {whatsappMethod === 'pairing' && !whatsappPairingCode && !whatsappConnected && <p className="whatsapp-pairing-advice">Se o código de oito caracteres não funcionar, use <b>QR Code</b>. Na Evolution API 2.3.7 a geração do código não garante que o WhatsApp consiga parear.</p>}
  {whatsappMethod === 'qr' && whatsappQr && !whatsappConnected && <div className="whatsapp-qr-panel">
    <h4>Leia o QR Code pelo WhatsApp</h4>
    <p>Use a câmera do WhatsApp conforme o passo 4 do tutorial acima.</p>
    <img className="whatsapp-qr-image" style={{ display: 'block', width: 240, maxWidth: '100%', height: 'auto', background: '#fff', padding: 12, borderRadius: 12, margin: '16px auto' }} src={whatsappQr.startsWith('data:') ? whatsappQr : 'data:image/png;base64,' + whatsappQr} alt="QR Code para conectar o WhatsApp" />
  </div>}
  {whatsappInstance && <small className="whatsapp-instance-label">Instância: {whatsappInstance}</small>}
</div>
  </section>
  <WhatsAppAiDashboard key={shop.id} shopId={shop.id} connected={whatsappConnected} connectionState={whatsappConnectionState} masked={whatsappLinkedMasked} connectionBusy={whatsappBusy}/>
</section>}{tab === 'notifications' && <section className="content-section push-guide-section">
  <div className="page-intro"><div><span className="eyebrow">AVISOS NO CELULAR</span><h2>Notificações</h2><p>Instale a agenda como aplicativo e receba alertas de agendamentos no seu telefone.</p></div><Bell size={24}/></div>
  <section className="panel push-activation-card">
    <div className="push-activation-heading"><div className="push-activation-icon"><Bell size={24}/></div><div><h3>Ativar notificações neste aparelho</h3><p>Escolha os agendamentos que devem chegar neste aparelho. Cada celular pode receber alertas de um profissional diferente.</p></div></div>
    <div className="push-status-line" role="status">
      <span className={'push-status-dot '+(notificationSubscribed?'is-on':notificationPermission==='denied'?'is-off':'')}/>
      <strong>{notificationSubscribed?'Aparelho vinculado ao OneSignal':notificationPermission==='denied'?'Notificações bloqueadas':notificationPermission==='unsupported'?'Navegador incompatível':notificationPermission==='granted'?'Permissão concedida, inscrição pendente':'Notificações ainda não ativadas'}</strong>
    </div>
    <div className="push-scope-summary"><Users size={19}/><div><small>Receber neste aparelho</small><strong>{notificationScope?notificationScope.barberId?(barbers.find(b=>b.id===notificationScope.barberId&&b.active)?.name||'Profissional indisponível'):'Todos os barbeiros':notificationSubscribed?'Todos os barbeiros (padrão)':'Escolha ao ativar'}</strong></div>{notificationSubscribed&&<button type="button" className="btn btn-outline btn-sm" disabled={notificationBusy||!pushReady} onClick={()=>setNotificationScopeOpen(true)}>Alterar</button>}</div>
    <div className="push-activation-actions">
      <button type="button" className="btn btn-primary" disabled={notificationBusy||!pushReady||notificationPermission==='unsupported'} onClick={enablePushNotifications}>{notificationBusy?<LoaderCircle className="spin" size={16}/>:<Bell size={16}/>} {notificationBusy?'Ativando...':notificationSubscribed?'Configurar notificações':'Ativar notificações'}</button>
      <button type="button" className="btn btn-outline" disabled={notificationBusy||!pushReady} onClick={getPushStatus}><CheckCircle2 size={16}/> Verificar status</button>
      <button type="button" className="btn btn-outline" disabled={!notificationSubscribed||notificationBusy} onClick={sendPushTest}><Bell size={16}/> Enviar notificação de teste</button>
    </div>
    {notificationMessage&&<p className="push-feedback">{notificationMessage}</p>}
    {notificationScopeOpen&&<NotificationScopePicker key={shop.id} barbers={barbers} initial={notificationScope?.barberId??null} onClose={()=>setNotificationScopeOpen(false)} onConfirm={barberId=>{setNotificationScopeOpen(false);void runPushCheck('activate',barberId)}}/>}
    {isIphoneDevice()&&!isStandaloneApp()&&<p className="push-important"><AlertTriangle size={17}/> No iPhone, primeiro abra o AgendaKopcode pelo ícone da Tela de Início. O Safari aberto em uma aba não consegue receber os alertas push deste aplicativo.</p>}
  </section>
  <section className="panel push-tutorial-panel">
    <div className="push-guide-title"><div><span className="eyebrow">GUIA ILUSTRADO</span><h3>Instale e receba notificações</h3><p>Escolha seu celular e siga os passos na ordem. As imagens são ilustrações, e os nomes dos menus podem variar com a versão do sistema.</p></div><Smartphone size={23}/></div>
    <div className="push-os-tabs" role="group" aria-label="Escolha o celular">
      <button type="button" className={notificationDevice==='iphone'?'selected':''} aria-pressed={notificationDevice==='iphone'} onClick={()=>setNotificationDevice('iphone')}><Smartphone size={17}/> iPhone / Safari</button>
      <button type="button" className={notificationDevice==='android'?'selected':''} aria-pressed={notificationDevice==='android'} onClick={()=>setNotificationDevice('android')}><Smartphone size={17}/> Android / Chrome</button>
    </div>
    {notificationDevice==='iphone'?<div className="push-instructions">
      <IphoneTutorialVideo />
      <p className="push-guide-note"><ShieldCheck size={17}/> Necessário iOS 16.4 ou mais recente. Para receber notificações, o site deve estar instalado na Tela de Início e aberto por seu ícone.</p>
      <ol className="push-guide-steps">
        <li><span className="push-step-number">1</span><div><h4>Abra o site no Safari</h4><p>No iPhone, abra o aplicativo <strong>Safari</strong>, digite <strong>agenda.kopcode.com.br/barber</strong> e entre com seu login de profissional.</p><div className="push-illustration push-illustration-safari"><span className="push-ui-bar">Safari <span>•••</span></span><div className="push-ui-address">🔒 agenda.kopcode.com.br</div><div className="push-ui-site"><Scissors size={18}/> agenda<span>kopcode</span></div><div className="push-ui-bottom"><Share size={21}/><span>Toque em Compartilhar</span></div></div></div></li>
        <li><span className="push-step-number">2</span><div><h4>Toque em Compartilhar e Adicionar à Tela de Início</h4><p>Toque no botão de <strong>Compartilhar</strong> do Safari (quadrado com uma seta para cima). Procure <strong>Adicionar à Tela de Início</strong>. Se não aparecer, role a lista ou use <strong>Editar Ações</strong>.</p><div className="push-illustration push-menu-illustration"><div><Share size={17}/> Compartilhar</div><div className="push-menu-highlight"><Plus size={18}/> Adicionar à Tela de Início <Check size={18}/></div><div><Home size={17}/> Criar atalho</div></div></div></li>
        <li><span className="push-step-number">3</span><div><h4>Confirme a instalação</h4><p>Deixe marcada a opção <strong>Abrir como App</strong> quando aparecer e toque em <strong>Adicionar</strong>. Depois saia do Safari e toque no ícone <strong>AgendaKopcode</strong> criado na Tela de Início.</p><div className="push-illustration push-home-illustration"><div className="push-app-tile"><Scissors size={28}/></div><div><strong>AgendaKopcode</strong><small>Abra por este ícone, não por uma aba do Safari</small></div><CheckCircle2 size={20}/></div></div></li>
        <li><span className="push-step-number">4</span><div><h4>Ative os avisos dentro do aplicativo</h4><p>Já no aplicativo instalado, faça login, abra <strong>Notificações</strong> e toque em <strong>Ativar notificações</strong>. Quando o iPhone perguntar, escolha <strong>Permitir</strong>.</p><div className="push-illustration push-permission-illustration"><Bell size={25}/><strong>AgendaKopcode deseja enviar notificações</strong><div><span>Não Permitir</span><b>Permitir ✓</b></div></div></div></li>
        <li><span className="push-step-number">5</span><div><h4>Confirme nas configurações do iPhone</h4><p>Se não receber avisos, abra <strong>Ajustes → Notificações → AgendaKopcode</strong> e permita notificações, sons e banners. Verifique também o modo <strong>Foco / Não Perturbe</strong>. Volte ao aplicativo e toque em <strong>Verificar status</strong>.</p></div></li>
      </ol>
      <a href="https://support.apple.com/pt-br/guide/iphone/iphea86e5236/ios" target="_blank" rel="noopener noreferrer" className="push-guide-official">Ver tutorial oficial da Apple <ExternalLink size={14}/></a>
    </div>:<div className="push-instructions">
      <p className="push-guide-note"><ShieldCheck size={17}/> Recomendamos usar o Chrome atualizado e permitir notificações tanto no navegador quanto nas configurações do Android.</p>
      <ol className="push-guide-steps">
        <li><span className="push-step-number">1</span><div><h4>Abra o AgendaKopcode no Chrome</h4><p>No celular Android, abra o <strong>Google Chrome</strong>, visite <strong>agenda.kopcode.com.br/barber</strong> e faça login.</p><div className="push-illustration push-illustration-safari"><span className="push-ui-bar">Chrome <MoreVertical size={16}/></span><div className="push-ui-address">🔒 agenda.kopcode.com.br</div><div className="push-ui-site"><Scissors size={18}/> agenda<span>kopcode</span></div><div className="push-ui-bottom"><MoreVertical size={19}/><span>Abra o menu ⋮</span></div></div></div></li>
        <li><span className="push-step-number">2</span><div><h4>Instale na Tela inicial</h4><p>Toque nos <strong>três pontinhos (⋮)</strong>, no canto superior do Chrome. Escolha <strong>Instalar aplicativo</strong> ou <strong>Adicionar à tela inicial</strong> e confirme.</p><div className="push-illustration push-menu-illustration"><div><MoreVertical size={17}/> Menu do Chrome</div><div className="push-menu-highlight"><Plus size={18}/> Instalar aplicativo <Check size={18}/></div><div><Home size={17}/> Adicionar à tela inicial</div></div></div></li>
        <li><span className="push-step-number">3</span><div><h4>Abra o aplicativo instalado</h4><p>Procure o ícone <strong>AgendaKopcode</strong> na tela inicial. Abra por ele e faça login com sua conta de barbeiro.</p><div className="push-illustration push-home-illustration"><div className="push-app-tile"><Scissors size={28}/></div><div><strong>AgendaKopcode</strong><small>Acesso rápido à sua agenda</small></div><CheckCircle2 size={20}/></div></div></li>
        <li><span className="push-step-number">4</span><div><h4>Permita notificações</h4><p>Entre na seção <strong>Notificações</strong> e toque em <strong>Ativar notificações</strong>. Na mensagem do navegador ou Android, escolha <strong>Permitir</strong>.</p><div className="push-illustration push-permission-illustration"><Bell size={25}/><strong>Permitir que AgendaKopcode envie notificações?</strong><div><span>Bloquear</span><b>Permitir ✓</b></div></div></div></li>
        <li><span className="push-step-number">5</span><div><h4>Se não chegar, revise as permissões</h4><p>No Android, abra <strong>Configurações → Apps → AgendaKopcode (ou Chrome) → Notificações</strong> e ative. Confira se <strong>Não Perturbe</strong> ou economia de bateria não estão silenciando alertas. Volte e toque em <strong>Verificar status</strong>.</p></div></li>
      </ol>
      <a href="https://support.google.com/chrome/answer/9658361?co=GENIE.Platform%3DAndroid&hl=pt-BR" target="_blank" rel="noopener noreferrer" className="push-guide-official">Ver tutorial oficial do Chrome <ExternalLink size={14}/></a>
    </div>}
    <div className="push-final-help"><HelpCircle size={18}/><div><strong>Não recebeu nenhuma notificação?</strong><p>O botão ativa este aparelho. As mensagens chegam apenas quando um evento do sistema é enviado ao seu usuário. Após vincular o aparelho, use Enviar notificação de teste. Se trocou de celular ou reinstalou o app, ative novamente.</p></div></div>
  </section>
</section>}{tab === 'hours' && <section className="content-section ak-hours-page"><div className="page-intro"><div><h2>Meus horários</h2><p>Organize seus dias de atendimento, expediente e pausas.</p></div></div><div className="ak-hours-summary"><article className="panel"><CalendarDays size={20}/><strong>{activeDaysCount} de 7 dias</strong><small>Dias de atendimento</small></article><article className="panel"><Clock3 size={20}/><strong>{breakDaysCount} dias</strong><small>Com pausa programada</small></article></div><form className="form-stack" onSubmit={saveHours} noValidate><fieldset disabled={hoursSaving} style={{border:0,padding:0,margin:0,minWidth:0}}>
  <section className="panel closure-picker">
    <h3>Fechar a barbearia</h3>
    <p className="muted">Escolha uma data e depois o tipo de fechamento. Os agendamentos existentes serão mantidos.</p>
    <label>Data<input type="date" min={today()} value={closingDate} onChange={e=>setClosingDate(e.target.value)}/></label>
    {chosenDay && closingDate>=today() && <div className="closure-options">
      <button type="button" className="btn btn-outline" disabled={!chosenDay.enabled||chosenDay.closedDates?.includes(closingDate)} onClick={()=>setDateClosed(closingDate,true)}>
        Fechar somente {weekDays[Number(closingKey)].toLowerCase()}, {closingDate.split('-').reverse().join('/')}
      </button>
      <button type="button" className="btn btn-outline" disabled={!chosenDay.enabled} onClick={()=>editHours(current=>({...current,[closingKey]:{...current[closingKey],enabled:false}}))}>
        Fechar {recurringLabels[Number(closingKey)]}
      </button>
      {!chosenDay.enabled && <p>Fechado {recurringLabels[Number(closingKey)]}. Para reabrir, ative o dia na rotina semanal abaixo.</p>}
    </div>}
    {Object.values(shopHoursInput).flatMap(d=>d.closedDates||[]).filter(d=>d>=today()).sort().map(d=>
      <div className="closure-item" key={d}><span>{weekDays[Number(dayKey(d))]}, {d.split('-').reverse().join('/')}</span>
      <button type="button" className="btn btn-outline" onClick={()=>setDateClosed(d,false)}>Remover exceção</button></div>)}
    <p className="muted">Salve as alterações no fim da página para aplicar os fechamentos.</p>
  </section>
  <h3>Rotina semanal</h3>
  <div className="ak-hours-grid">{[1,2,3,4,5,6,0].map(day=>{const key=String(day), item=shopHoursInput[key]; const change=(patch:Partial<OpeningDay>)=>editHours(current=>({...current,[key]:{...current[key],...patch}}));return <article className="panel ak-hours-day" key={key}><div className="ak-hours-heading"><strong>{weekDays[day]}</strong><label className="ak-hours-switch"><input type="checkbox" checked={item.enabled} onChange={e=>change({enabled:e.target.checked})}/><span className={item.enabled?'ak-hours-open':'ak-hours-closed'}>{item.enabled?'Atendimento':'Fechado'}</span></label></div>{item.enabled?<><div className="ak-hours-times"><label>Abertura<input type="time" required value={item.start} onChange={e=>change({start:e.target.value})}/></label><label>Fechamento<input type="time" required value={item.end} onChange={e=>change({end:e.target.value})}/></label></div><div className="ak-hours-break"><label className="ak-hours-switch"><input type="checkbox" checked={item.breakEnabled===true} onChange={e=>change({breakEnabled:e.target.checked,breakStart:item.breakStart||'12:00',breakEnd:item.breakEnd||'13:30'})}/><span>Horário de pausa</span></label>{item.breakEnabled&&<div className="ak-hours-times"><label>Fecha para pausa<input type="time" required value={item.breakStart??'12:00'} onChange={e=>change({breakStart:e.target.value})}/></label><label>Retorna às<input type="time" required value={item.breakEnd??'13:30'} onChange={e=>change({breakEnd:e.target.value})}/></label></div>}</div><small className="ak-hours-period">{item.breakEnabled?item.start+' – '+(item.breakStart||'12:00')+'  •  '+(item.breakEnd||'13:30')+' – '+item.end:item.start+' – '+item.end}</small><button type="button" className="btn btn-outline" onClick={()=>editHours(current=>Object.fromEntries(Object.entries(current).map(([k,d])=>[k,d.enabled?{...item,closedDates:d.closedDates}:d])))}>Copiar para os outros dias abertos</button></>:<p className="muted">Sem atendimento semanal neste dia.</p>}</article>})}</div></fieldset>{hoursMessage&&<div role="status" className="panel" style={{padding:14}}>{hoursMessage}</div>}<div className="panel ak-hours-save"><div><strong>{shopHoursDirty?'Alterações não salvas':'Horários de atendimento'}</strong><p className="muted">O expediente e as pausas definem os horários disponíveis para novos agendamentos.</p></div><button type="submit" className="btn btn-primary" disabled={hoursSaving||!shopHoursDirty}>{hoursSaving?<LoaderCircle className="spin" size={16}/>:<Check size={16}/>} Salvar horários</button></div></form></section>}{tab === 'settings' && <section className="content-section"><div className="page-intro"><div><h2>Minha barbearia</h2><p>Atualize os dados públicos do estabelecimento.</p></div><button type="submit" form="shop-settings-form" className="btn btn-primary" disabled={busy || !shopSettingsDirty}>{busy?<LoaderCircle className="spin" size={16}/>:<Check size={16}/>} {busy?"Salvando...":"Salvar alterações"}</button></div><section className="panel settings-panel"><form id="shop-settings-form" className="form-stack" onSubmit={saveShop}><label>Nome da barbearia<input required value={shopNameInput} onChange={e => setShopNameInput(e.target.value)} /></label><label>Descrição para os clientes<textarea value={shopDescriptionInput} onChange={e => setShopDescriptionInput(e.target.value)} placeholder="Conte um pouco sobre sua barbearia" rows={3} /></label><label>Endereço (opcional)<input value={shopAddressInput} onChange={e => setShopAddressInput(e.target.value)} placeholder="Rua, número, bairro e cidade" /></label><label>Endereço do link<input required value={shopSlugInput} onChange={e => setShopSlugInput(slugify(e.target.value))} /><small>Link público: {window.location.origin}/b/{slugify(shopSlugInput)}</small></label><label>WhatsApp para contato<input type="tel" value={shopPhoneInput} onChange={e => setShopPhoneInput(e.target.value)} placeholder="(00) 00000-0000" /><small>Direciona os botões de WhatsApp da página pública.</small></label><label>Instagram (opcional)<input value={shopInstagramInput} onChange={e=>setShopInstagramInput(e.target.value)} placeholder="@sua.barber ou https://www.instagram.com/sua.barber/" /><small>Informe o perfil da barbearia. O atalho aparece somente quando configurado.</small></label><label>Tema da página de agendamento<select value={shopPublicThemeInput} onChange={e => setShopPublicThemeInput(normalizePublicTheme(e.target.value))}><option value="light">Claro (padrão)</option><option value="dark">Escuro</option></select><small>Define a aparência do link que seus clientes acessam, sem alterar o tema do seu painel.</small></label><label>Cor de destaque<input type="color" value={shopThemeInput} onChange={e => setShopThemeInput(e.target.value)} /><small>Usada nos detalhes da página pública.</small></label><div className="upload-grid"><div><strong>Logo da barbearia</strong>{shopLogoUrlInput && <img className="upload-preview logo-preview" src={shopLogoUrlInput} alt="Prévia do logo" />}<label className="photo-upload"><ImagePlus size={16} /> Escolher logo do aparelho<input type="file" accept="image/*" onChange={e => { void handleShopImage(e.target.files?.[0], 'logo'); e.currentTarget.value = '' }} /></label></div><div><strong>Foto de capa</strong>{shopCoverUrlInput && <img className="upload-preview cover-preview" src={shopCoverUrlInput} alt="Prévia da capa" />}<label className="photo-upload"><ImagePlus size={16} /> Escolher capa do aparelho<input type="file" accept="image/*" onChange={e => { void handleShopImage(e.target.files?.[0], 'cover'); e.currentTarget.value = '' }} /></label></div></div><p className="muted">Imagens de até 8 MB. As alterações são publicadas ao salvar.</p><button type="submit" className="btn btn-primary" disabled={busy || !shopSettingsDirty}>{busy?<LoaderCircle className="spin" size={16}/>:<Settings size={16}/>} {busy?"Salvando...":"Salvar alterações"}</button></form><div className="settings-share"><h3>Link de agendamento</h3><p>Compartilhe nas redes sociais ou envie diretamente aos clientes.</p><code>{window.location.origin}/b/{shop.slug}</code><button className="btn btn-outline" onClick={copyLink}><Copy size={15} /> Copiar link</button></div></section>{shopSettingsDirty&&<div className="shop-save-dock" role="status"><span><span className="shop-save-dot"/><strong>Alterações não salvas</strong></span><button type="submit" form="shop-settings-form" className="btn btn-primary" disabled={busy}>{busy?<LoaderCircle className="spin" size={16}/>:<Check size={16}/>} {busy?"Salvando...":"Salvar agora"}</button></div>}<div className="privacy-banner"><ShieldCheck /><div><strong>Separação de dados</strong><p>O banco valida a associação dos profissionais, serviços e atendimentos à mesma barbearia.</p></div></div></section>}
    <OnboardingAssistant shopId={shop.id} shopName={shop.name} shopSlug={shop.slug} userId={session.user.id}
      currentTab={tab === 'subscriptions' || tab === 'hours' || tab === 'recovery' ? 'overview' : tab} onNavigate={nextTab => { setTab(nextTab); setMobileNav(false) }}
      reopenToken={onboardingOpenToken} barberCount={barbers.filter(barber => barber.active).length}
      serviceCount={services.filter(service => service.active).length} productCount={products.length} />
    {completionAppointment && <div className="completion-modal-backdrop" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget && !busy) setCompletionAppointment(null) }}><section className="completion-modal" role="dialog" aria-modal="true" aria-labelledby="completion-modal-title"><div className="panel-title"><div><span className="eyebrow">FECHAMENTO DO ATENDIMENTO</span><h2 id="completion-modal-title">Concluir corte</h2><p>{completionAppointment.client_name} · {services.find(s => s.id === completionAppointment.service_id)?.name || 'Serviço'}</p></div><button className="icon-button" type="button" disabled={busy} onClick={() => setCompletionAppointment(null)} aria-label="Fechar"><X size={18}/></button></div><div className="completion-service-total"><span>Valor do serviço</span><strong>{money(Number(completionAppointment.price_at_booking ?? services.find(s => s.id === completionAppointment.service_id)?.price ?? 0))}</strong></div><label>Forma de pagamento<select value={completionPaymentMethod} onChange={e => setCompletionPaymentMethod(e.target.value as typeof completionPaymentMethod)}><option value="dinheiro">Dinheiro</option><option value="credito">Cartão de crédito</option><option value="debito">Cartão de débito</option><option value="pix">Pix</option><option value="outro">Outro</option></select></label><div className="completion-two-fields"><label>Desconto (R$)<input type="number" min="0" max={Number(completionAppointment.price_at_booking ?? services.find(s => s.id === completionAppointment.service_id)?.price ?? 0)} step="0.01" value={completionDiscount} onChange={e => setCompletionDiscount(e.target.value)}/></label><label>Motivo do desconto<input value={completionDiscountReason} onChange={e => setCompletionDiscountReason(e.target.value)} placeholder="Ex.: cortesia, promoção" /></label></div><div className="completion-products"><h3>Produtos vendidos neste atendimento</h3><p>Opcional. A venda será registrada e o estoque baixado automaticamente.</p><div className="completion-product-add"><label>Produto<select value={completionProductId} onChange={e => setCompletionProductId(e.target.value)}><option value="">Selecione um produto</option>{products.filter(p => p.active && p.stock_quantity > 0).map(p => <option key={p.id} value={p.id}>{p.name} · {money(p.price)} · estoque {p.stock_quantity}</option>)}</select></label><label>Qtd.<input type="number" min="1" step="1" value={completionProductQuantity} onChange={e => setCompletionProductQuantity(e.target.value)}/></label><button className="btn btn-outline" type="button" onClick={addCompletionProduct} disabled={!completionProductId || busy}><Plus size={15}/> Adicionar</button></div>{completionItems.length > 0 && <div className="completion-item-list">{completionItems.map(item => { const product = products.find(p => p.id === item.product_id); return <div className="completion-item" key={item.product_id}><span>{product?.name || 'Produto'} × {item.quantity}</span><strong>{money(Number(product?.price || 0) * item.quantity)}</strong><button type="button" className="text-action" onClick={() => setCompletionItems(items => items.filter(x => x.product_id !== item.product_id))} disabled={busy}>Remover</button></div>})}</div>}</div><div className="completion-grand-total"><span>Total a receber</span><strong>{money(Math.max(0, Number(completionAppointment.price_at_booking ?? services.find(s => s.id === completionAppointment.service_id)?.price ?? 0) - Number(completionDiscount || 0)) + completionItems.reduce((sum,item) => sum + Number(products.find(p => p.id === item.product_id)?.price || 0) * item.quantity, 0))}</strong></div><p className="completion-note">O desconto é aplicado ao serviço. Os produtos são lançados separadamente e não entram no cálculo da comissão do barbeiro.</p><div className="completion-actions"><button className="btn btn-outline" type="button" disabled={busy} onClick={() => setCompletionAppointment(null)}>Cancelar</button><button className="btn btn-primary" type="button" disabled={busy} onClick={confirmAppointmentCompletion}>{busy ? 'Salvando...' : 'Confirmar e concluir'}</button></div></section></div>}<footer className="dashboard-footer">© {new Date().getFullYear()} AgendaKopcode <span>·</span> Sua agenda, seu negócio.</footer></div></main>
}

function AppointmentRow({ a, barbers, services, onStatus }: { a: Appointment; barbers: Barber[]; services: Service[]; onStatus: (a: Appointment, status: Appointment['status']) => void }) {
  const barber = barbers.find(b => b.id === a.barber_id)
  const service = services.find(s => s.id === a.service_id)
  return <div className="appointment-row"><div className="appointment-time-box"><strong>{formatTime(a.starts_at)}</strong><small>{formatDate(a.starts_at)}</small></div><div className="appointment-client"><strong>{a.client_name}</strong><small>{service?.name||'Serviço'} · {barber?.name||'Profissional'}</small>{a.notes&&<small className="appointment-notes">Obs.: {a.notes}</small>}<small className="appointment-price">{money(Number(a.price_at_booking??service?.price??0))}</small><a href={'https://wa.me/' + a.client_phone.replace(/\D/g, '')} target="_blank" rel="noreferrer">{a.client_phone}</a></div><span className={'status-pill status-' + a.status}>{({ pending: 'Pendente', confirmed: 'Confirmado', cancelled: 'Cancelado', completed: 'Concluído', no_show: 'Não compareceu' } as Record<string, string>)[a.status]}</span>{a.status === 'completed' && <small className="appointment-payment-info">{({dinheiro:'Dinheiro',credito:'Crédito',debito:'Débito',pix:'Pix',outro:'Outro'} as Record<string,string>)[a.payment_method || ''] || 'Pagamento registrado'}{Number(a.discount_amount || 0) > 0 ? ' · Desconto ' + money(Number(a.discount_amount)) : ''}</small>}<select aria-label="Status do atendimento" value={a.status} onChange={e => onStatus(a, e.target.value as Appointment['status'])}><option value="pending">Pendente</option><option value="confirmed">Confirmado</option><option value="completed">Concluído</option><option value="no_show">Não compareceu</option><option value="cancelled">Cancelar</option></select></div>
}

function LoadingScreen() {
  return <main className="loading-screen"><div className="loading-brand"><Brand /><LoaderCircle className="spin" size={25} /></div><p>Preparando seu espaço...</p></main>
}

export default App
