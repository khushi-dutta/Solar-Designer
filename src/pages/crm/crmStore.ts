import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type RoofType = 'tin_shed' | 'flat_rcc' | 'ground_mount' | 'multi_pitch';
export type ProjectType = 'residential' | 'commercial' | 'utility';
export type CustomerStatus = 'Lead' | 'Site Assessed' | 'In Design' | 'Proposal Ready' | 'Closed Won';

export interface Customer {
  id: string;
  name: string;
  company: string;
  email: string;
  phone: string;
  address: string;
  city: string;
  lat: number;
  lng: number;
  roofType: RoofType;
  projectType: ProjectType;
  targetCapacityKw: number;
  monthlyBillRs: number;
  tariffRateRs: number;
  availableRoofAreaSqm: number;
  status: CustomerStatus;
  createdAt: string;
  updatedAt: string;
  notes: string;
  preferredModuleType: string;
  preferredInverterType: string;
  solarAccessScore: number;
  estAnnualSavingsRs: number;
}

interface CrmStoreState {
  customers: Customer[];
  selectedCustomerId: string | null;
  searchQuery: string;
  filterStatus: string;
  filterRoofType: string;
  filterProjectType: string;
  sortBy: 'newest' | 'capacity_desc' | 'savings_desc';
  
  // Actions
  addCustomer: (customer: Omit<Customer, 'id' | 'createdAt' | 'updatedAt'>) => Customer;
  updateCustomer: (id: string, updates: Partial<Customer>) => void;
  deleteCustomer: (id: string) => void;
  selectCustomer: (id: string | null) => void;
  setSearchQuery: (query: string) => void;
  setFilterStatus: (status: string) => void;
  setFilterRoofType: (roofType: string) => void;
  setFilterProjectType: (projectType: string) => void;
  setSortBy: (sortBy: 'newest' | 'capacity_desc' | 'savings_desc') => void;
  resetDemoData: () => void;
}

const DEMO_CUSTOMERS: Customer[] = [
  {
    id: 'cust_01',
    name: 'Rajesh Sharma',
    company: 'SunPower Auto Engineering Works',
    email: 'r.sharma@sunpowerauto.in',
    phone: '+91 98230 41519',
    address: 'Plot 42, MIDC Industrial Area, Chinchwad, Pune, Maharashtra 411019',
    city: 'Pune',
    lat: 18.6414,
    lng: 73.8087,
    roofType: 'tin_shed',
    projectType: 'commercial',
    targetCapacityKw: 120,
    monthlyBillRs: 145000,
    tariffRateRs: 9.20,
    availableRoofAreaSqm: 1400,
    status: 'Proposal Ready',
    createdAt: '2026-07-02T10:30:00Z',
    updatedAt: '2026-07-15T14:20:00Z',
    notes: 'Industrial trapezoidal sheet metal roof. No parapet obstructions. Client requests N-type TopCon 560W bifacial modules with aluminum walkway grills along central axis.',
    preferredModuleType: 'Bifacial 560W N-Type TopCon',
    preferredInverterType: 'String Inverter 110kW (Sungrow / Huawei)',
    solarAccessScore: 97.4,
    estAnnualSavingsRs: 1580000
  },
  {
    id: 'cust_02',
    name: 'Sneha Reddy',
    company: 'Deccan CleanTech IT Park',
    email: 'sneha.r@deccantech.com',
    phone: '+91 99401 82341',
    address: 'Block C, Gachibowli Financial District, Hyderabad, Telangana 500032',
    city: 'Hyderabad',
    lat: 17.4399,
    lng: 78.3489,
    roofType: 'flat_rcc',
    projectType: 'commercial',
    targetCapacityKw: 250,
    monthlyBillRs: 310000,
    tariffRateRs: 10.50,
    availableRoofAreaSqm: 3200,
    status: 'In Design',
    createdAt: '2026-07-05T11:15:00Z',
    updatedAt: '2026-07-14T09:45:00Z',
    notes: 'RCC flat terrace with 1.2m concrete parapet wall and two HVAC chillers on south-west corner. Require aerodynamic non-penetrating ballast mounting structure.',
    preferredModuleType: 'Monocrystalline 550W Half-Cut',
    preferredInverterType: 'String Inverter 125kW Dual MPPT',
    solarAccessScore: 94.8,
    estAnnualSavingsRs: 3420000
  },
  {
    id: 'cust_03',
    name: 'Aarav Mehta',
    company: 'Mehta Private Villa',
    email: 'aarav.mehta@gmail.com',
    phone: '+91 98790 55432',
    address: '14, Silver Oak Bunglows, SG Highway, Thaltej, Ahmedabad, Gujarat 380054',
    city: 'Ahmedabad',
    lat: 23.0489,
    lng: 72.5086,
    roofType: 'multi_pitch',
    projectType: 'residential',
    targetCapacityKw: 15,
    monthlyBillRs: 18500,
    tariffRateRs: 7.80,
    availableRoofAreaSqm: 210,
    status: 'Site Assessed',
    createdAt: '2026-07-08T16:00:00Z',
    updatedAt: '2026-07-13T18:10:00Z',
    notes: 'Residential villa with south and west sloping clay tile roof faces. Solar water tank located on north gable. Microinverters recommended due to afternoon chimney shading.',
    preferredModuleType: 'All-Black 460W Residential Premium',
    preferredInverterType: 'Enphase IQ8+ Microinverter Array',
    solarAccessScore: 91.2,
    estAnnualSavingsRs: 195000
  },
  {
    id: 'cust_04',
    name: 'Vikram Rathore',
    company: 'Rathore Textiles & Spinning Mills',
    email: 'vrathore@rathoretextiles.in',
    phone: '+91 94140 78651',
    address: 'RIICO Industrial Area Phase 2, Bhilwara Road, Jaipur, Rajasthan 302022',
    city: 'Jaipur',
    lat: 26.9124,
    lng: 75.7873,
    roofType: 'tin_shed',
    projectType: 'commercial',
    targetCapacityKw: 380,
    monthlyBillRs: 460000,
    tariffRateRs: 9.60,
    availableRoofAreaSqm: 4500,
    status: 'Proposal Ready',
    createdAt: '2026-07-01T08:20:00Z',
    updatedAt: '2026-07-16T08:00:00Z',
    notes: 'Large industrial shed with 15-degree tilt facing exact South. High wind zone (47 m/s). Client wants full 3D layout simulation and CEA 2013 electrical single line diagram.',
    preferredModuleType: 'Bifacial 575W Dual-Glass',
    preferredInverterType: 'Centralized String 250kW Station',
    solarAccessScore: 98.6,
    estAnnualSavingsRs: 4920000
  },
  {
    id: 'cust_05',
    name: 'Priya Patel',
    company: 'GreenHorizon Co-Op Housing Society',
    email: 'secretary@greenhorizon-society.org',
    phone: '+91 98451 11290',
    address: 'Tower A & B Rooftop, Whitefield Main Road, Bangalore, Karnataka 560066',
    city: 'Bangalore',
    lat: 12.9698,
    lng: 77.7500,
    roofType: 'flat_rcc',
    projectType: 'commercial',
    targetCapacityKw: 65,
    monthlyBillRs: 78000,
    tariffRateRs: 8.80,
    availableRoofAreaSqm: 850,
    status: 'Lead',
    createdAt: '2026-07-12T14:45:00Z',
    updatedAt: '2026-07-12T14:45:00Z',
    notes: 'Apartment clubhouse and common elevator power offsets. Multiple lift headroom structures create localized morning shadows. 5-degree elevated tilt structures needed.',
    preferredModuleType: 'Monocrystalline 540W PERC',
    preferredInverterType: 'String Inverter 60kW Multi-MPPT',
    solarAccessScore: 93.5,
    estAnnualSavingsRs: 750000
  },
  {
    id: 'cust_06',
    name: 'Sunil Verma',
    company: 'Verma Agro Cold Storage Pvt Ltd',
    email: 'sunil@vermaagrocold.com',
    phone: '+91 98110 66781',
    address: 'NH-44 Bypass Road, Sonipat, Haryana 131001',
    city: 'Delhi NCR',
    lat: 28.9931,
    lng: 77.0151,
    roofType: 'tin_shed',
    projectType: 'commercial',
    targetCapacityKw: 180,
    monthlyBillRs: 220000,
    tariffRateRs: 9.40,
    availableRoofAreaSqm: 2200,
    status: 'In Design',
    createdAt: '2026-07-10T12:00:00Z',
    updatedAt: '2026-07-15T16:30:00Z',
    notes: 'Cold storage insulated polyurethane sandwich panel roof. Requires specialized standing-seam clamps without roof penetration to preserve thermal seal.',
    preferredModuleType: 'Bifacial 560W N-Type TopCon',
    preferredInverterType: 'String Inverter 100kW Smart Cooled',
    solarAccessScore: 96.8,
    estAnnualSavingsRs: 2380000
  }
];

export const useCrmStore = create<CrmStoreState>()(
  persist(
    (set) => ({
      customers: DEMO_CUSTOMERS,
      selectedCustomerId: null,
      searchQuery: '',
      filterStatus: 'all',
      filterRoofType: 'all',
      filterProjectType: 'all',
      sortBy: 'newest',

      addCustomer: (customerData) => {
        const id = `cust_${Date.now()}`;
        const now = new Date().toISOString();
        const newCustomer: Customer = {
          ...customerData,
          id,
          createdAt: now,
          updatedAt: now,
        };
        set((state) => ({
          customers: [newCustomer, ...state.customers],
          selectedCustomerId: id,
        }));
        return newCustomer;
      },

      updateCustomer: (id, updates) => {
        const now = new Date().toISOString();
        set((state) => ({
          customers: state.customers.map((c) =>
            c.id === id ? { ...c, ...updates, updatedAt: now } : c
          ),
        }));
      },

      deleteCustomer: (id) => {
        set((state) => ({
          customers: state.customers.filter((c) => c.id !== id),
          selectedCustomerId: state.selectedCustomerId === id ? null : state.selectedCustomerId,
        }));
      },

      selectCustomer: (id) => set({ selectedCustomerId: id }),
      setSearchQuery: (query) => set({ searchQuery: query }),
      setFilterStatus: (status) => set({ filterStatus: status }),
      setFilterRoofType: (roofType) => set({ filterRoofType: roofType }),
      setFilterProjectType: (projectType) => set({ filterProjectType: projectType }),
      setSortBy: (sortBy) => set({ sortBy }),
      resetDemoData: () => set({ customers: DEMO_CUSTOMERS, selectedCustomerId: null })
    }),
    {
      name: 'xe-solar-crm-storage',
    }
  )
);
