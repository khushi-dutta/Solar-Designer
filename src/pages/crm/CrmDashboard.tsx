import React, { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { 
  Plus, Search, Filter, SlidersHorizontal, Users, Zap, DollarSign, 
  CheckCircle2, ArrowRight, Eye, Trash2, Building2, Home, Sun, 
  MapPin, Phone, Mail, RotateCcw, Sparkles 
} from 'lucide-react';
import { useCrmStore, Customer, RoofType, ProjectType } from './crmStore';
import CrmCustomerModal from './CrmCustomerModal';
import { useDesignStore, MODULE_DATABASE, INVERTER_DATABASE, matchesProjectType } from '../../components/solar-studio/store/designStore';
import './CrmDashboard.css';

export default function CrmDashboard() {
  const navigate = useNavigate();
  const store = useCrmStore();
  const designStore = useDesignStore();

  const [activeTab, setActiveTab] = useState<'all' | 'commercial' | 'residential' | 'utility'>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [customerToEdit, setCustomerToEdit] = useState<Customer | null>(null);

  // Filter and sort customers
  const filteredCustomers = useMemo(() => {
    let list = [...store.customers];

    // Tab filter
    if (activeTab !== 'all') {
      list = list.filter((c) => c.projectType === activeTab);
    }

    // Search query
    if (store.searchQuery.trim()) {
      const q = store.searchQuery.toLowerCase();
      list = list.filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          c.company.toLowerCase().includes(q) ||
          c.city.toLowerCase().includes(q) ||
          c.address.toLowerCase().includes(q) ||
          c.notes.toLowerCase().includes(q)
      );
    }

    // Status filter
    if (store.filterStatus !== 'all') {
      list = list.filter((c) => c.status === store.filterStatus);
    }

    // Roof Type filter
    if (store.filterRoofType !== 'all') {
      list = list.filter((c) => c.roofType === store.filterRoofType);
    }

    // Sort
    if (store.sortBy === 'capacity_desc') {
      list.sort((a, b) => b.targetCapacityKw - a.targetCapacityKw);
    } else if (store.sortBy === 'savings_desc') {
      list.sort((a, b) => b.estAnnualSavingsRs - a.estAnnualSavingsRs);
    } else {
      // newest
      list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    }

    return list;
  }, [
    store.customers,
    activeTab,
    store.searchQuery,
    store.filterStatus,
    store.filterRoofType,
    store.sortBy
  ]);

  // Aggregate stats
  const totalCustomersCount = store.customers.length;
  const totalPipelineKw = store.customers.reduce((acc, c) => acc + c.targetCapacityKw, 0);
  const totalAnnualSavingsRs = store.customers.reduce((acc, c) => acc + c.estAnnualSavingsRs, 0);
  const proposalReadyCount = store.customers.filter((c) => c.status === 'Proposal Ready').length;

  const handleLaunchStudio = (customer: Customer) => {
    store.selectCustomer(customer.id);

    // Seed designStore for quick launch
    const defaultModule = MODULE_DATABASE.find(m => matchesProjectType(m, customer.projectType) && m.brand !== 'Generic') ||
                          MODULE_DATABASE.find(m => matchesProjectType(m, customer.projectType)) ||
                          MODULE_DATABASE[0];
    const defaultInverter = INVERTER_DATABASE.find(i => matchesProjectType(i, customer.projectType) && i.brand !== 'Generic') ||
                            INVERTER_DATABASE.find(i => matchesProjectType(i, customer.projectType)) ||
                            INVERTER_DATABASE[0];

    designStore.setProjectConfig({
      type: customer.projectType,
      defaultModuleId: defaultModule.id,
      defaultInverterId: defaultInverter.id,
    });

    designStore.setLocationData({
      address: customer.address,
      lat: customer.lat,
      lng: customer.lng,
      elevation: 0,
      imageUrl: ''
    });

    navigate('/studio');
  };

  const handleOpenNewModal = () => {
    setCustomerToEdit(null);
    setModalOpen(true);
  };

  const handleOpenEditModal = (customer: Customer) => {
    setCustomerToEdit(customer);
    setModalOpen(true);
  };

  const formatLakhs = (rs: number) => {
    if (rs >= 100000) {
      return `₹${(rs / 100000).toFixed(2)} Lakhs`;
    }
    return `₹${rs.toLocaleString()}`;
  };

  const getStatusClass = (status: string) => {
    switch (status) {
      case 'Proposal Ready': return 'status-proposal-ready';
      case 'In Design': return 'status-in-design';
      case 'Site Assessed': return 'status-site-assessed';
      case 'Closed Won': return 'status-closed-won';
      default: return 'status-lead';
    }
  };

  const getRoofIcon = (roofType: RoofType) => {
    switch (roofType) {
      case 'tin_shed': return <Building2 size={15} />;
      case 'flat_rcc': return <Home size={15} />;
      case 'ground_mount': return <Sun size={15} />;
      default: return <Building2 size={15} />;
    }
  };

  const getRoofLabel = (roofType: RoofType) => {
    switch (roofType) {
      case 'tin_shed': return 'Industrial Tin Shed';
      case 'flat_rcc': return 'Flat RCC Terrace';
      case 'ground_mount': return 'Ground Mount Field';
      default: return 'Multi-Pitch Villa';
    }
  };

  return (
    <div className="crm-root">
      <div className="crm-container">
        
        {/* Top Navbar */}
        <nav className="crm-navbar">
          <div className="crm-brand" onClick={() => navigate('/')}>
            <div className="crm-brand-icon">
              <span style={{ fontFamily: 'Syne', fontWeight: 800, fontSize: 16 }}>XE</span>
            </div>
            <span className="crm-brand-text">XE SOLAR</span>
            <span className="crm-brand-badge">CLIENT PORTAL</span>
          </div>

          <div className="crm-nav-actions">
            <button className="crm-btn-ghost" onClick={() => navigate('/')}>
              ← Home Page
            </button>
            <button className="crm-btn-ghost" onClick={() => navigate('/studio')}>
              Blank 3D Studio
            </button>
            <button className="crm-btn-primary" onClick={handleOpenNewModal}>
              <Plus size={16} /> New Customer & Project
            </button>
          </div>
        </nav>

        {/* Header Title Section */}
        <header className="crm-header">
          <div>
            <div className="crm-eyebrow">
              XE SOLAR • CLIENT & ASSET MANAGEMENT PORTAL
            </div>
            <h1 className="crm-title">Customer & Project CRM</h1>
            <p className="crm-subtitle">
              Manage client leads, site assessments, and roof specifications before launching the 3D Solar Studio. Select a client below or create a new engineering profile.
            </p>
          </div>

          <button
            className="crm-btn-outline"
            onClick={() => {
              if (window.confirm('Reset all CRM customer records back to the initial 6 demo clients?')) {
                store.resetDemoData();
              }
            }}
          >
            <RotateCcw size={14} /> Reset Demo Clients
          </button>
        </header>

        {/* KPI Metrics Row */}
        <section className="crm-kpis">
          <div className="crm-kpi-card">
            <div className="crm-kpi-info">
              <span className="crm-kpi-label">Total Customers</span>
              <span className="crm-kpi-value">{totalCustomersCount}</span>
              <span className="crm-kpi-sub">Active client accounts</span>
            </div>
            <div className="crm-kpi-icon">
              <Users size={20} />
            </div>
          </div>

          <div className="crm-kpi-card">
            <div className="crm-kpi-info">
              <span className="crm-kpi-label">Pipeline Capacity</span>
              <span className="crm-kpi-value">{totalPipelineKw.toLocaleString()} kWp</span>
              <span className="crm-kpi-sub">+180 kWp this week</span>
            </div>
            <div className="crm-kpi-icon">
              <Zap size={20} />
            </div>
          </div>

          <div className="crm-kpi-card">
            <div className="crm-kpi-info">
              <span className="crm-kpi-label">Annual Est. Savings</span>
              <span className="crm-kpi-value">{formatLakhs(totalAnnualSavingsRs)}</span>
              <span className="crm-kpi-sub">Total client reduction</span>
            </div>
            <div className="crm-kpi-icon">
              <DollarSign size={20} />
            </div>
          </div>

          <div className="crm-kpi-card">
            <div className="crm-kpi-info">
              <span className="crm-kpi-label">Proposals Ready</span>
              <span className="crm-kpi-value">{proposalReadyCount}</span>
              <span className="crm-kpi-sub">Ready for client sign-off</span>
            </div>
            <div className="crm-kpi-icon">
              <CheckCircle2 size={20} />
            </div>
          </div>
        </section>

        {/* Search and Filters Bar */}
        <section className="crm-controls">
          <div className="crm-search-box">
            <Search size={16} className="crm-search-icon" />
            <input
              type="text"
              className="crm-search-input"
              placeholder="Search by customer name, company, city, address or notes..."
              value={store.searchQuery}
              onChange={(e) => store.setSearchQuery(e.target.value)}
            />
          </div>

          <div className="crm-filter-group">
            <select
              className="crm-select"
              value={store.filterStatus}
              onChange={(e) => store.setFilterStatus(e.target.value)}
            >
              <option value="all">All Statuses</option>
              <option value="Lead">Lead</option>
              <option value="Site Assessed">Site Assessed</option>
              <option value="In Design">In Design</option>
              <option value="Proposal Ready">Proposal Ready</option>
              <option value="Closed Won">Closed Won</option>
            </select>

            <select
              className="crm-select"
              value={store.filterRoofType}
              onChange={(e) => store.setFilterRoofType(e.target.value)}
            >
              <option value="all">All Roof Types</option>
              <option value="tin_shed">Industrial Tin Shed</option>
              <option value="flat_rcc">Flat RCC Terrace</option>
              <option value="ground_mount">Ground Mount Field</option>
              <option value="multi_pitch">Multi-Pitch Villa</option>
            </select>

            <select
              className="crm-select"
              value={store.sortBy}
              onChange={(e) => store.setSortBy(e.target.value as any)}
            >
              <option value="newest">Sort: Newest Added</option>
              <option value="capacity_desc">Sort: Capacity (High to Low)</option>
              <option value="savings_desc">Sort: Annual Savings (High to Low)</option>
            </select>
          </div>
        </section>

        {/* Tabs Row */}
        <section className="crm-tabs">
          <button
            className={`crm-tab-btn ${activeTab === 'all' ? 'active' : ''}`}
            onClick={() => setActiveTab('all')}
          >
            All Clients <span className="crm-tab-count">{store.customers.length}</span>
          </button>
          <button
            className={`crm-tab-btn ${activeTab === 'commercial' ? 'active' : ''}`}
            onClick={() => setActiveTab('commercial')}
          >
            Commercial & Industrial <span className="crm-tab-count">{store.customers.filter(c => c.projectType === 'commercial').length}</span>
          </button>
          <button
            className={`crm-tab-btn ${activeTab === 'residential' ? 'active' : ''}`}
            onClick={() => setActiveTab('residential')}
          >
            Residential <span className="crm-tab-count">{store.customers.filter(c => c.projectType === 'residential').length}</span>
          </button>
          <button
            className={`crm-tab-btn ${activeTab === 'utility' ? 'active' : ''}`}
            onClick={() => setActiveTab('utility')}
          >
            Utility Scale <span className="crm-tab-count">{store.customers.filter(c => c.projectType === 'utility').length}</span>
          </button>
        </section>

        {/* Customer Cards Grid */}
        {filteredCustomers.length === 0 ? (
          <div className="crm-empty-state">
            <Users className="crm-empty-icon" />
            <h3 style={{ fontSize: 20, fontWeight: 800, color: '#000000', marginBottom: 8 }}>No matching customers found</h3>
            <p style={{ color: '#666666', maxWidth: 450, margin: '0 auto 20px', lineHeight: 1.6 }}>
              We couldn't find any solar client projects matching your current search or filter criteria.
            </p>
            <button className="crm-btn-primary" onClick={handleOpenNewModal}>
              <Plus size={16} /> Add First Customer
            </button>
          </div>
        ) : (
          <div className="crm-grid">
            {filteredCustomers.map((customer) => (
              <div key={customer.id} className="crm-card">
                
                {/* Top User Info & Status */}
                <div className="crm-card-header">
                  <div className="crm-card-user">
                    <div className="crm-card-name">
                      {customer.name}
                    </div>
                    <div className="crm-card-company">
                      {customer.company}
                    </div>
                  </div>

                  <span className={`crm-status-badge ${getStatusClass(customer.status)}`}>
                    {customer.status}
                  </span>
                </div>

                {/* Metrics 2x2 Grid */}
                <div className="crm-card-metrics">
                  <div className="crm-metric-item">
                    <span className="crm-metric-lbl">Target Capacity</span>
                    <span className="crm-metric-val">
                      <Zap size={14} />
                      {customer.targetCapacityKw} kWp
                    </span>
                  </div>

                  <div className="crm-metric-item">
                    <span className="crm-metric-lbl">Monthly Bill</span>
                    <span className="crm-metric-val">
                      <DollarSign size={14} />
                      ₹{(customer.monthlyBillRs / 1000).toFixed(0)}k / mo
                    </span>
                  </div>

                  <div className="crm-metric-item">
                    <span className="crm-metric-lbl">Roof Type</span>
                    <span className="crm-metric-val" style={{ fontSize: 13, color: '#111111', fontWeight: 600 }}>
                      {getRoofIcon(customer.roofType)}
                      {getRoofLabel(customer.roofType)}
                    </span>
                  </div>

                  <div className="crm-metric-item">
                    <span className="crm-metric-lbl">Location</span>
                    <span className="crm-metric-val" style={{ fontSize: 13, color: '#111111', fontWeight: 600 }}>
                      <MapPin size={14} />
                      {customer.city}
                    </span>
                  </div>
                </div>

                {/* Notes Summary */}
                <div className="crm-card-notes">
                  <strong style={{ color: '#111111' }}>Site Notes:</strong> {customer.notes || 'No specific notes recorded yet.'}
                </div>

                {/* Bottom Actions */}
                <div className="crm-card-actions">
                  <button 
                    className="crm-btn-launch" 
                    onClick={() => handleLaunchStudio(customer)}
                    title="Launch 3D Studio for this customer"
                  >
                    Open in 3D Studio <ArrowRight size={15} />
                  </button>

                  <button 
                    className="crm-btn-details" 
                    onClick={() => handleOpenEditModal(customer)}
                    title="View and edit customer profile"
                  >
                    <Eye size={16} />
                  </button>

                  <button 
                    className="crm-btn-details"
                    onClick={() => {
                      if (window.confirm(`Delete customer "${customer.name}" and their project record?`)) {
                        store.deleteCustomer(customer.id);
                      }
                    }}
                    title="Delete customer"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>

              </div>
            ))}
          </div>
        )}

      </div>

      {/* New / Edit Customer Modal */}
      {modalOpen && (
        <CrmCustomerModal
          customerToEdit={customerToEdit}
          onClose={() => setModalOpen(false)}
        />
      )}
    </div>
  );
}
