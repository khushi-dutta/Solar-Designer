import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { X, Building2, Home, Sun, Zap, DollarSign, Calculator, ArrowRight } from 'lucide-react';
import { useCrmStore, Customer, RoofType, ProjectType } from './crmStore';
import { useDesignStore, MODULE_DATABASE, INVERTER_DATABASE, matchesProjectType } from '../../components/solar-studio/store/designStore';

interface Props {
  customerToEdit: Customer | null;
  onClose: () => void;
}

export default function CrmCustomerModal({ customerToEdit, onClose }: Props) {
  const navigate = useNavigate();
  const store = useCrmStore();
  const designStore = useDesignStore();

  const isEdit = !!customerToEdit;

  const [name, setName] = useState('');
  const [company, setCompany] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('Pune');
  const [lat, setLat] = useState(18.5204);
  const [lng, setLng] = useState(73.8567);

  const [projectType, setProjectType] = useState<ProjectType>('commercial');
  const [roofType, setRoofType] = useState<RoofType>('tin_shed');
  const [status, setStatus] = useState<Customer['status']>('Lead');

  const [monthlyBillRs, setMonthlyBillRs] = useState(145000);
  const [tariffRsPerKwh, setTariffRsPerKwh] = useState(11.5);
  const [roofAreaSqM, setRoofAreaSqM] = useState(1200);
  const [notes, setNotes] = useState('');

  // Load values if editing
  useEffect(() => {
    if (customerToEdit) {
      setName(customerToEdit.name);
      setCompany(customerToEdit.company);
      setPhone(customerToEdit.phone);
      setEmail(customerToEdit.email);
      setAddress(customerToEdit.address);
      setCity(customerToEdit.city);
      setLat(customerToEdit.lat);
      setLng(customerToEdit.lng);
      setProjectType(customerToEdit.projectType);
      setRoofType(customerToEdit.roofType);
      setStatus(customerToEdit.status);
      setMonthlyBillRs(customerToEdit.monthlyBillRs);
      setTariffRsPerKwh(customerToEdit.tariffRsPerKwh);
      setRoofAreaSqM(customerToEdit.roofAreaSqM);
      setNotes(customerToEdit.notes);
    }
  }, [customerToEdit]);

  // City preset coordinates helper
  const handleCityChange = (newCity: string) => {
    setCity(newCity);
    const coords: Record<string, [number, number]> = {
      'Pune': [18.5204, 73.8567],
      'Mumbai': [19.0760, 72.8777],
      'Delhi NCR': [28.6139, 77.2090],
      'Bangalore': [12.9716, 77.5946],
      'Hyderabad': [17.3850, 78.4867],
      'Ahmedabad': [23.0225, 72.5714],
      'Chennai': [13.0827, 80.2707],
      'Jaipur': [26.9124, 75.7873],
    };
    if (coords[newCity]) {
      setLat(coords[newCity][0]);
      setLng(coords[newCity][1]);
    }
  };

  // Live Calculations (Physics & Financial Sizing)
  const monthlyKwhConsumption = monthlyBillRs / (tariffRsPerKwh || 1);
  const dailyKwhConsumption = monthlyKwhConsumption / 30;
  // Assume 4.2 peak sun hours average across India
  const recommendedKwFromBill = Math.round((dailyKwhConsumption / 4.2) * 1.15); // 15% system losses factor
  const maxKwFromRoofArea = Math.round(roofAreaSqM / 8.5); // ~8.5 sqm per kWp with aisles
  const targetCapacityKw = Math.min(Math.max(1, recommendedKwFromBill), Math.max(1, maxKwFromRoofArea));

  const estAnnualGenerationKwh = Math.round(targetCapacityKw * 4.2 * 365 * 0.81);
  const estAnnualSavingsRs = Math.round(estAnnualGenerationKwh * tariffRsPerKwh);

  const handleSave = () => {
    if (!name.trim() || !company.trim()) {
      alert('Please enter both Customer Name and Company / Property Title.');
      return null;
    }

    const payload: Omit<Customer, 'id' | 'createdAt' | 'updatedAt'> = {
      name: name.trim(),
      company: company.trim(),
      phone: phone.trim() || '+91 98765 43210',
      email: email.trim() || 'client@company.in',
      address: address.trim() || `${company}, ${city}, India`,
      city,
      lat,
      lng,
      projectType,
      roofType,
      status,
      monthlyBillRs: Number(monthlyBillRs) || 0,
      tariffRsPerKwh: Number(tariffRsPerKwh) || 10,
      targetCapacityKw,
      roofAreaSqM: Number(roofAreaSqM) || 500,
      estAnnualGenerationKwh,
      estAnnualSavingsRs,
      notes: notes.trim() || `Auto-sized system: ${targetCapacityKw} kWp based on monthly bill ₹${monthlyBillRs}.`
    };

    if (isEdit && customerToEdit) {
      store.updateCustomer(customerToEdit.id, payload);
      return customerToEdit.id;
    } else {
      const newCustomer = store.addCustomer(payload);
      return newCustomer.id;
    }
  };

  const handleSaveAndLaunch = () => {
    const customerId = handleSave();
    if (!customerId) return;

    store.selectCustomer(customerId);

    // Seed designStore
    const defaultModule = MODULE_DATABASE.find(m => matchesProjectType(m, projectType) && m.brand !== 'Generic') ||
                          MODULE_DATABASE.find(m => matchesProjectType(m, projectType)) ||
                          MODULE_DATABASE[0];
    const defaultInverter = INVERTER_DATABASE.find(i => matchesProjectType(i, projectType) && i.brand !== 'Generic') ||
                            INVERTER_DATABASE.find(i => matchesProjectType(i, projectType)) ||
                            INVERTER_DATABASE[0];

    designStore.setProjectConfig({
      type: projectType,
      defaultModuleId: defaultModule.id,
      defaultInverterId: defaultInverter.id,
    });

    designStore.setLocationData({
      address: address || `${company}, ${city}, India`,
      lat,
      lng,
      elevation: 0,
      imageUrl: ''
    });

    onClose();
    navigate('/studio');
  };

  return (
    <div className="crm-modal-backdrop" onClick={onClose}>
      <div className="crm-modal-card" onClick={(e) => e.stopPropagation()}>
        
        {/* Modal Header */}
        <div className="crm-modal-header">
          <div>
            <h2 className="crm-modal-title">
              {isEdit ? 'Edit Customer & Project Profile' : 'Add New Customer & Project'}
            </h2>
            <div className="crm-modal-subtitle">
              Enter client property details. The sizing engine computes capacity and financial returns instantly.
            </div>
          </div>
          <button className="crm-modal-close" onClick={onClose} title="Close">
            <X size={20} />
          </button>
        </div>

        {/* Modal Scrollable Body */}
        <div className="crm-modal-body">
          
          {/* Section 1: Client & Location Profile */}
          <div className="crm-form-section">
            <div className="crm-section-heading">
              <span>01. Client Contact & Location</span>
            </div>

            <div className="crm-form-grid">
              <div className="crm-field">
                <label className="crm-label">Primary Contact Name *</label>
                <input
                  type="text"
                  className="crm-input"
                  placeholder="e.g. Rajesh Sharma"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </div>

              <div className="crm-field">
                <label className="crm-label">Company / Property Title *</label>
                <input
                  type="text"
                  className="crm-input"
                  placeholder="e.g. SunPower Engineering Works"
                  value={company}
                  onChange={(e) => setCompany(e.target.value)}
                  required
                />
              </div>

              <div className="crm-field">
                <label className="crm-label">Phone Number</label>
                <input
                  type="text"
                  className="crm-input"
                  placeholder="+91 98765 43210"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </div>

              <div className="crm-field">
                <label className="crm-label">Email Address</label>
                <input
                  type="email"
                  className="crm-input"
                  placeholder="client@company.in"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>

              <div className="crm-field">
                <label className="crm-label">City / Region</label>
                <select
                  className="crm-input"
                  value={city}
                  onChange={(e) => handleCityChange(e.target.value)}
                >
                  <option value="Pune">Pune</option>
                  <option value="Mumbai">Mumbai</option>
                  <option value="Delhi NCR">Delhi NCR</option>
                  <option value="Bangalore">Bangalore</option>
                  <option value="Hyderabad">Hyderabad</option>
                  <option value="Ahmedabad">Ahmedabad</option>
                  <option value="Chennai">Chennai</option>
                  <option value="Jaipur">Jaipur</option>
                </select>
              </div>

              <div className="crm-field">
                <label className="crm-label">CRM Pipeline Stage</label>
                <select
                  className="crm-input"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as any)}
                >
                  <option value="Lead">Lead (Initial Inquiry)</option>
                  <option value="Site Assessed">Site Assessed (Ready for Layout)</option>
                  <option value="In Design">In Design (CAD/3D Work)</option>
                  <option value="Proposal Ready">Proposal Ready (Deck Generated)</option>
                  <option value="Closed Won">Closed Won (Project Signed)</option>
                </select>
              </div>

              <div className="crm-field full-width">
                <label className="crm-label">Exact Site Address / Landmark</label>
                <input
                  type="text"
                  className="crm-input"
                  placeholder="Plot 42, MIDC Industrial Area, Chinchwad, Pune"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                />
              </div>
            </div>
          </div>

          {/* Section 2: Roof & Structural Profile */}
          <div className="crm-form-section">
            <div className="crm-section-heading">
              <span>02. Roof Profile & Project Category</span>
            </div>

            <div className="crm-form-grid">
              <div className="crm-field">
                <label className="crm-label">Project Category</label>
                <select
                  className="crm-input"
                  value={projectType}
                  onChange={(e) => setProjectType(e.target.value as any)}
                >
                  <option value="commercial">Commercial & Industrial (C&I)</option>
                  <option value="residential">Residential (Rooftop / Villa)</option>
                  <option value="utility">Utility Scale (Ground Mount)</option>
                </select>
              </div>

              <div className="crm-field">
                <label className="crm-label">Available Usable Roof Area (m²)</label>
                <input
                  type="number"
                  className="crm-input"
                  value={roofAreaSqM}
                  onChange={(e) => setRoofAreaSqM(Number(e.target.value))}
                />
              </div>
            </div>

            <div className="crm-field full-width">
              <label className="crm-label">Select Primary Roof Type</label>
              <div className="crm-roof-grid">
                
                <div
                  className={`crm-roof-option ${roofType === 'tin_shed' ? 'active' : ''}`}
                  onClick={() => setRoofType('tin_shed')}
                >
                  <Building2 className="crm-roof-icon" />
                  <span className="crm-roof-label">Industrial Tin Shed</span>
                  <span style={{ fontSize: 11, color: roofType === 'tin_shed' ? '#e5e7eb' : '#737373' }}>
                    Trapezoidal / Klip-Lok
                  </span>
                </div>

                <div
                  className={`crm-roof-option ${roofType === 'flat_rcc' ? 'active' : ''}`}
                  onClick={() => setRoofType('flat_rcc')}
                >
                  <Home className="crm-roof-icon" />
                  <span className="crm-roof-label">Flat RCC Terrace</span>
                  <span style={{ fontSize: 11, color: roofType === 'flat_rcc' ? '#e5e7eb' : '#737373' }}>
                    Concrete with parapet
                  </span>
                </div>

                <div
                  className={`crm-roof-option ${roofType === 'ground_mount' ? 'active' : ''}`}
                  onClick={() => setRoofType('ground_mount')}
                >
                  <Sun className="crm-roof-icon" />
                  <span className="crm-roof-label">Ground Mount Field</span>
                  <span style={{ fontSize: 11, color: roofType === 'ground_mount' ? '#e5e7eb' : '#737373' }}>
                    Open land / solar farm
                  </span>
                </div>

                <div
                  className={`crm-roof-option ${roofType === 'multi_pitch' ? 'active' : ''}`}
                  onClick={() => setRoofType('multi_pitch')}
                >
                  <Home className="crm-roof-icon" />
                  <span className="crm-roof-label">Multi-Pitch Villa</span>
                  <span style={{ fontSize: 11, color: roofType === 'multi_pitch' ? '#e5e7eb' : '#737373' }}>
                    Sloped tile / shingle roof
                  </span>
                </div>

              </div>
            </div>
          </div>

          {/* Section 3: Energy Consumption & Live Simulation Box */}
          <div className="crm-form-section">
            <div className="crm-section-heading">
              <span>03. Energy Consumption & Auto-Sizing Engine</span>
            </div>

            <div className="crm-form-grid">
              <div className="crm-field">
                <label className="crm-label">Avg. Monthly Electricity Bill (₹)</label>
                <input
                  type="number"
                  className="crm-input"
                  value={monthlyBillRs}
                  onChange={(e) => setMonthlyBillRs(Number(e.target.value))}
                />
              </div>

              <div className="crm-field">
                <label className="crm-label">Grid Tariff / Unit (₹/kWh)</label>
                <input
                  type="number"
                  step="0.5"
                  className="crm-input"
                  value={tariffRsPerKwh}
                  onChange={(e) => setTariffRsPerKwh(Number(e.target.value))}
                />
              </div>
            </div>

            {/* Live Auto-Sizing Box (Monochrome Precision) */}
            <div className="crm-sim-box">
              <div className="crm-sim-item">
                <span className="crm-sim-lbl">Recommended System Capacity</span>
                <span className="crm-sim-val">~ {targetCapacityKw} kWp</span>
                <span style={{ fontSize: 11, color: '#555555' }}>
                  Auto-sized for 100% bill offset
                </span>
              </div>

              <div className="crm-sim-item">
                <span className="crm-sim-lbl">Est. Annual Generation</span>
                <span className="crm-sim-val">{estAnnualGenerationKwh.toLocaleString()} kWh/yr</span>
                <span style={{ fontSize: 11, color: '#555555' }}>
                  Indian weather NOCT modeling
                </span>
              </div>

              <div className="crm-sim-item">
                <span className="crm-sim-lbl">Projected Client Annual Savings</span>
                <span className="crm-sim-val">₹{estAnnualSavingsRs.toLocaleString()}</span>
                <span style={{ fontSize: 11, color: '#555555' }}>
                  At ₹{tariffRsPerKwh}/unit escalation
                </span>
              </div>
            </div>
          </div>

          {/* Section 4: Notes */}
          <div className="crm-form-section">
            <div className="crm-section-heading">
              <span>04. Site Engineering & Assessment Notes</span>
            </div>
            <textarea
              className="crm-textarea"
              rows={3}
              placeholder="e.g., Client requested Tier-1 bifacial modules only. 15 kW inverter required near main DB switchboard..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>

        </div>

        {/* Modal Footer Actions */}
        <div className="crm-modal-footer">
          <button className="crm-btn-secondary" onClick={onClose}>
            Cancel
          </button>
          
          <div style={{ display: 'flex', gap: 12 }}>
            <button className="crm-btn-secondary" onClick={() => { handleSave(); onClose(); }}>
              Save to CRM
            </button>
            <button className="crm-btn-submit" onClick={handleSaveAndLaunch}>
              Save & Launch 3D Studio <ArrowRight size={16} />
            </button>
          </div>
        </div>

      </div>
    </div>
  );
}
