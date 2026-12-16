import { createFileRoute } from '@tanstack/react-router';
import { useState, useEffect, useMemo } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { MapPin, Loader2, Navigation, CheckCircle, Clock, ArrowLeft, Sparkles, Route as RouteIcon } from 'lucide-react';
import { format, differenceInMinutes } from 'date-fns';
import { PageSkeleton, EmptyState } from '@/components/ui/page-states';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';

export const Route = createFileRoute('/doctor-visits')({
  component: DoctorVisitsPage,
});

function DoctorVisitsPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isLocating, setIsLocating] = useState(false);

  // Form State
  const [doctorName, setDoctorName] = useState('');
  const [hospitalName, setHospitalName] = useState('');
  const [contactNumber, setContactNumber] = useState('');
  const [visitPurpose, setVisitPurpose] = useState('');
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('new') === '1') {
      setIsDialogOpen(true);
      window.history.replaceState({}, document.title, window.location.pathname);
    }
    const handleNewVisit = () => setIsDialogOpen(true);
    window.addEventListener('hrms:new-doctor-visit', handleNewVisit);
    return () => window.removeEventListener('hrms:new-doctor-visit', handleNewVisit);
  }, []);

  // Fetch Employee ID
  const { data: employee } = useQuery({
    queryKey: ['employee-profile', user?.id],
    enabled: !!user?.id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('employees')
        .select('id, full_name, department, designation')
        .eq('user_id', user!.id)
        .single();
      if (error) throw error;
      return data;
    },
  });

  // Fetch Visits
  const { data: visits, isLoading } = useQuery({
    queryKey: ['my-doctor-visits', employee?.id],
    enabled: !!employee?.id,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from('doctor_visits')
        .select('*')
        .eq('employee_id', employee!.id)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  const getCoordinates = async (): Promise<{ lat: number; lon: number; accuracy: number }> => {
    if (!navigator.geolocation) {
      throw new Error('Geolocation is not supported by your browser');
    }

    let lat: number | null = null;
    let lon: number | null = null;
    let accuracy = 0;

    try {
      const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: true,
          timeout: 10000,
          maximumAge: 0,
        });
      });
      lat = pos.coords.latitude;
      lon = pos.coords.longitude;
      accuracy = pos.coords.accuracy;
    } catch (err: any) {
      if (err?.code === 1) throw err; // Permission denied

      try {
        // Fallback to low accuracy
        const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
          navigator.geolocation.getCurrentPosition(resolve, reject, {
            enableHighAccuracy: false,
            timeout: 8000,
            maximumAge: 60000,
          });
        });
        lat = pos.coords.latitude;
        lon = pos.coords.longitude;
        accuracy = pos.coords.accuracy;
      } catch (lowAccErr: any) {
        if (lowAccErr?.code === 1) throw lowAccErr;

        // Try IP fallback
        try {
          const ipRes = await fetch("https://ipapi.co/json/");
          const ipData = await ipRes.json();
          if (ipData?.latitude && ipData?.longitude) {
            lat = ipData.latitude;
            lon = ipData.longitude;
            accuracy = 5000; // Approximate accuracy for IP
            toast.info("Using approximate network location.");
          }
        } catch {
          // IP fallback failed
        }
      }
    }

    if (!lat || !lon) {
      throw new Error("Location access is strictly required to check in or out. Please enable location permissions.");
    }

    return { lat, lon, accuracy };
  };

  const reverseGeocode = async (lat: number, lon: number): Promise<string> => {
    try {
      const response = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lon}&zoom=18&addressdetails=1`);
      if (!response.ok) throw new Error('Failed to reverse geocode');
      const data = await response.json();
      return data.display_name || 'Address not found';
    } catch (error) {
      console.error('Geocoding error:', error);
      return 'Address not found (Offline or service unavailable)';
    }
  };

  const checkInMutation = useMutation({
    mutationFn: async (visitData: any) => {
      const { error } = await (supabase as any).from('doctor_visits').insert([visitData]);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success('Doctor visit checked in successfully.');
      setIsDialogOpen(false);
      resetForm();
      queryClient.invalidateQueries({ queryKey: ['my-doctor-visits'] });
    },
    onError: (error: any) => {
      toast.error(error.message || 'Failed to check in');
    },
  });

  const checkOutMutation = useMutation({
    mutationFn: async ({ id, checkoutData }: { id: string; checkoutData: any }) => {
      const { error } = await (supabase as any)
        .from('doctor_visits')
        .update(checkoutData)
        .eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success('Doctor visit checked out successfully.');
      queryClient.invalidateQueries({ queryKey: ['my-doctor-visits'] });
    },
    onError: (error: any) => {
      toast.error(error.message || 'Failed to check out');
    },
  });

  const resetForm = () => {
    setDoctorName('');
    setHospitalName('');
    setContactNumber('');
    setVisitPurpose('');
    setNotes('');
  };

  const handleCheckIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!employee) return toast.error('Employee record not found');
    if (!doctorName || !hospitalName || !visitPurpose) return toast.error('Please fill required fields');

    setIsLocating(true);
    try {
      const position = await getCoordinates();
      const lat = position.lat;
      const lon = position.lon;
      const accuracy = position.accuracy;
      
      toast('Location captured successfully', { description: `Accuracy: ${accuracy.toFixed(0)}m` });
      
      const address = await reverseGeocode(lat, lon);

      await checkInMutation.mutateAsync({
        employee_id: employee.id,
        doctor_name: doctorName,
        hospital_name: hospitalName,
        contact_number: contactNumber,
        visit_purpose: visitPurpose,
        notes: notes,
        check_in_latitude: lat,
        check_in_longitude: lon,
        check_in_accuracy: accuracy,
        check_in_address: address,
        check_in_time: new Date().toISOString(),
        status: 'Checked In',
      });
    } catch (error: any) {
      if (error.code === 1) toast.error("Location permission was denied. Please enable location permission and try again.");
      else if (error.code === 2) toast.error("Unable to determine your current location. Please check your GPS/location settings.");
      else if (error.code === 3) toast.error("Location request timed out. Please try again.");
      else toast.error(error.message || 'Failed to capture location');
    } finally {
      setIsLocating(false);
    }
  };

  const handleCheckOut = async (visit: any) => {
    setIsLocating(true);
    try {
      const position = await getCoordinates();
      const lat = position.lat;
      const lon = position.lon;
      const accuracy = position.accuracy;
      const address = await reverseGeocode(lat, lon);
      
      const checkInTime = new Date(visit.check_in_time);
      const checkOutTime = new Date();
      const duration = differenceInMinutes(checkOutTime, checkInTime);

      await checkOutMutation.mutateAsync({
        id: visit.id,
        checkoutData: {
          check_out_latitude: lat,
          check_out_longitude: lon,
          check_out_accuracy: accuracy,
          check_out_address: address,
          check_out_time: checkOutTime.toISOString(),
          visit_duration: Math.max(0, duration),
          status: 'Completed',
        }
      });
    } catch (error: any) {
      if (error.code === 1) toast.error("Location permission was denied. Please enable location permission and try again.");
      else if (error.code === 2) toast.error("Unable to determine your current location. Please check your GPS/location settings.");
      else if (error.code === 3) toast.error("Location request timed out. Please try again.");
      else toast.error(error.message || 'Failed to capture location');
    } finally {
      setIsLocating(false);
    }
  };

  const activeVisits = visits?.filter((v: any) => v.status === 'Checked In') || [];
  const completedVisits = visits?.filter((v: any) => v.status === 'Completed' || v.status === 'Cancelled') || [];

  const todayYmd = new Date().toLocaleDateString('en-CA');
  const todaysVisits = useMemo(() => {
    return (visits || [])
      .filter((v: any) => {
        const d = String(v.visit_date || v.check_in_time || '').slice(0, 10);
        return d === todayYmd;
      })
      .sort((a: any, b: any) =>
        String(a.check_in_time || '').localeCompare(String(b.check_in_time || ''))
      );
  }, [visits, todayYmd]);

  const recentDoctorPresets = useMemo(() => {
    const seen = new Set<string>();
    const list: { doctor_name: string; hospital_name: string; contact_number?: string; visit_purpose?: string }[] = [];
    for (const v of visits || []) {
      const doc = (v.doctor_name || '').trim();
      const hosp = (v.hospital_name || '').trim();
      if (!doc || !hosp) continue;
      const key = `${doc.toLowerCase()}||${hosp.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      list.push({
        doctor_name: doc,
        hospital_name: hosp,
        contact_number: v.contact_number || '',
        visit_purpose: v.visit_purpose || '',
      });
      if (list.length >= 5) break;
    }
    return list;
  }, [visits]);

  return (
    <div className="p-4 md:p-6 lg:p-8 max-w-7xl mx-auto space-y-6 animate-in fade-in duration-500">
      {/* Style 1: Dark Indigo Hero Command Banner */}
      <div className="rounded-3xl bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-white p-6 md:p-7 shadow-xl border border-indigo-900/40 relative overflow-hidden">
        <div className="absolute -right-24 -top-24 size-72 rounded-full bg-indigo-500/20 blur-3xl pointer-events-none" />
        <div className="absolute -left-16 -bottom-24 size-64 rounded-full bg-emerald-500/10 blur-3xl pointer-events-none" />

        <div className="relative z-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => window.history.back()}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-[11px] font-bold text-indigo-100 transition-colors"
              >
                <ArrowLeft className="size-3.5" /> Back
              </button>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/30 text-[11px] font-bold uppercase tracking-wider text-emerald-200">
                <MapPin className="size-3.5" /> GPS Field Tracking
              </span>
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-black tracking-tight text-white">Doctor Visits</h1>
            <p className="text-sm text-indigo-200/80 font-medium">
              Check in at hospitals &amp; clinics with live GPS coordinates and view today&apos;s route.
            </p>
          </div>

          <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
            <DialogTrigger asChild>
              <Button className="w-full sm:w-auto h-11 px-5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-white font-black shadow-lg shadow-emerald-500/25 gap-2">
                <MapPin className="size-4" />
                New Visit Check-In
              </Button>
            </DialogTrigger>
          <DialogContent className="sm:max-w-[500px] max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>New Doctor Visit</DialogTitle>
              <DialogDescription>Fill details and capture current GPS location to check in.</DialogDescription>
            </DialogHeader>
            <form onSubmit={handleCheckIn} className="space-y-4 py-4">
              <div className="bg-slate-50 dark:bg-slate-800/50 p-3 rounded-lg border text-sm mb-4">
                <div className="flex justify-between mb-1">
                  <span className="text-muted-foreground">Employee:</span>
                  <span className="font-semibold">{employee?.full_name || 'Loading...'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Dept:</span>
                  <span className="font-semibold">{employee?.department || 'N/A'}</span>
                </div>
              </div>

              {recentDoctorPresets.length > 0 && (
                <div className="space-y-1.5">
                  <Label className="text-[11px] font-bold uppercase tracking-wider text-indigo-600 flex items-center gap-1">
                    <Sparkles className="size-3" /> Quick Repeat Recent Doctor
                  </Label>
                  <div className="flex flex-wrap gap-1.5">
                    {recentDoctorPresets.map((preset) => (
                      <button
                        key={`${preset.doctor_name}-${preset.hospital_name}`}
                        type="button"
                        onClick={() => {
                          setDoctorName(preset.doctor_name);
                          setHospitalName(preset.hospital_name);
                          if (preset.contact_number) setContactNumber(preset.contact_number);
                          if (preset.visit_purpose) setVisitPurpose(preset.visit_purpose);
                        }}
                        className="px-2.5 py-1 rounded-full text-[11px] font-semibold border border-indigo-200 bg-indigo-50/70 text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-950/50 dark:border-indigo-800 dark:text-indigo-300 transition-colors"
                      >
                        {preset.doctor_name} • {preset.hospital_name}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <Label htmlFor="doctorName">Doctor Name <span className="text-red-500">*</span></Label>
                <Input id="doctorName" placeholder="e.g. Dr. Rajesh Patel" value={doctorName} onChange={(e) => setDoctorName(e.target.value)} required />
              </div>
              
              <div className="space-y-2">
                <Label htmlFor="hospitalName">Hospital / Clinic Name <span className="text-red-500">*</span></Label>
                <Input id="hospitalName" placeholder="e.g. Apollo Hospital" value={hospitalName} onChange={(e) => setHospitalName(e.target.value)} required />
              </div>

              <div className="space-y-2">
                <Label htmlFor="contactNumber">Contact Number (Optional)</Label>
                <Input id="contactNumber" type="tel" placeholder="Phone number" value={contactNumber} onChange={(e) => setContactNumber(e.target.value)} />
              </div>

              <div className="space-y-2">
                <Label htmlFor="visitPurpose">Visit Purpose <span className="text-red-500">*</span></Label>
                <Select value={visitPurpose} onValueChange={setVisitPurpose} required>
                  <SelectTrigger>
                    <SelectValue placeholder="Select purpose" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Doctor Meeting">Doctor Meeting</SelectItem>
                    <SelectItem value="Product Discussion">Product Discussion</SelectItem>
                    <SelectItem value="Follow-up">Follow-up</SelectItem>
                    <SelectItem value="Sales Visit">Sales Visit</SelectItem>
                    <SelectItem value="Business Meeting">Business Meeting</SelectItem>
                    <SelectItem value="New Doctor Introduction">New Doctor Introduction</SelectItem>
                    <SelectItem value="Hospital Visit">Hospital Visit</SelectItem>
                    <SelectItem value="Other">Other</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="notes">Visit Notes (Optional)</Label>
                <Textarea id="notes" placeholder="Any discussion notes..." value={notes} onChange={(e) => setNotes(e.target.value)} className="min-h-[80px]" />
              </div>
              
              <DialogFooter className="mt-6">
                <Button type="button" variant="outline" onClick={() => setIsDialogOpen(false)} disabled={isLocating}>Cancel</Button>
                <Button type="submit" disabled={isLocating} className="gap-2 w-full sm:w-auto">
                  {isLocating ? <Loader2 className="size-4 animate-spin" /> : <Navigation className="size-4" />}
                  {isLocating ? 'Capturing Location...' : '📍 Check In & Capture Location'}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
        </div>

        {/* 4 Glass KPI Badges */}
        <div className="relative z-10 grid grid-cols-2 lg:grid-cols-4 gap-3.5 mt-6 pt-5 border-t border-white/10">
          <div className="rounded-2xl bg-white/10 border border-white/15 backdrop-blur-md p-4">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-widest text-indigo-200">Today&apos;s Visits</span>
              <RouteIcon className="size-4 text-indigo-300" />
            </div>
            <p className="text-2xl font-black text-white mt-1.5 tabular-nums">{todaysVisits.length}</p>
            <p className="text-[11px] text-indigo-200/75 mt-0.5">{todayYmd}</p>
          </div>
          <div className="rounded-2xl bg-white/10 border border-white/15 backdrop-blur-md p-4">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-widest text-emerald-200">Active Check-Ins</span>
              <Clock className="size-4 text-emerald-300" />
            </div>
            <p className="text-2xl font-black text-white mt-1.5 tabular-nums">{activeVisits.length}</p>
            <p className="text-[11px] text-indigo-200/75 mt-0.5">{activeVisits.length > 0 ? 'Tap card below to check out' : 'No active visit'}</p>
          </div>
          <div className="rounded-2xl bg-white/10 border border-white/15 backdrop-blur-md p-4">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-widest text-sky-200">Completed</span>
              <CheckCircle className="size-4 text-sky-300" />
            </div>
            <p className="text-2xl font-black text-white mt-1.5 tabular-nums">{completedVisits.length}</p>
            <p className="text-[11px] text-indigo-200/75 mt-0.5">Total logged history</p>
          </div>
          <div className="rounded-2xl bg-white/10 border border-white/15 backdrop-blur-md p-4">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-widest text-amber-200">Recent Doctors</span>
              <Sparkles className="size-4 text-amber-300" />
            </div>
            <p className="text-2xl font-black text-white mt-1.5 tabular-nums">{recentDoctorPresets.length}</p>
            <p className="text-[11px] text-indigo-200/75 mt-0.5">1-tap repeat presets ready</p>
          </div>
        </div>
      </div>

      {todaysVisits.length > 0 && (
        <div className="rounded-2xl border bg-white dark:bg-slate-900/90 p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
              <RouteIcon className="size-4 text-indigo-600" /> Today&apos;s Route Timeline
            </h2>
            <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
              {todaysVisits.length} visit{todaysVisits.length !== 1 ? 's' : ''} today
            </span>
          </div>
          <div className="relative pl-5 space-y-4 before:content-[''] before:absolute before:left-[7px] before:top-2 before:bottom-2 before:w-0.5 before:bg-indigo-200 dark:before:bg-indigo-900">
            {todaysVisits.map((v: any) => (
              <div key={v.id} className="relative flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-slate-50/80 dark:bg-slate-950/60 p-3 rounded-xl border">
                <span
                  className={`absolute -left-[19px] top-4 size-3 rounded-full border-2 border-white dark:border-slate-900 ${
                    v.status === 'Checked In' ? 'bg-emerald-500 animate-pulse' : 'bg-indigo-600'
                  }`}
                />
                <div className="min-w-0">
                  <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                    {v.doctor_name} <span className="text-xs font-medium text-muted-foreground">• {v.hospital_name}</span>
                  </p>
                  {v.check_in_address && (
                    <p className="text-[11px] text-muted-foreground line-clamp-1">{v.check_in_address}</p>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0 text-xs font-semibold">
                  <span className="px-2 py-0.5 rounded bg-white dark:bg-slate-900 border">
                    {v.check_in_time ? format(new Date(v.check_in_time), 'hh:mm a') : '--'}
                    {v.check_out_time ? ` → ${format(new Date(v.check_out_time), 'hh:mm a')}` : ' → Active'}
                  </span>
                  {v.visit_duration != null && (
                    <span className="text-indigo-600 dark:text-indigo-400 font-bold">{v.visit_duration}m</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {activeVisits.length > 0 && (
        <div className="space-y-4">
          <h2 className="text-lg font-bold text-slate-800 dark:text-slate-200">Active Visits</h2>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {activeVisits.map((visit: any) => (
              <Card key={visit.id} className="border-emerald-200 bg-emerald-50/30 dark:bg-emerald-950/10 dark:border-emerald-900/50">
                <CardHeader className="pb-2">
                  <div className="flex justify-between items-start">
                    <CardTitle className="text-base text-emerald-700 dark:text-emerald-400">{visit.doctor_name}</CardTitle>
                    <Badge variant="outline" className="bg-emerald-100 text-emerald-800 dark:bg-emerald-900 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800">
                      Checked In
                    </Badge>
                  </div>
                  <CardDescription>{visit.hospital_name}</CardDescription>
                </CardHeader>
                <CardContent className="text-sm space-y-2 pb-2">
                  <div className="flex items-center gap-2 text-slate-600 dark:text-slate-400">
                    <Clock className="size-3.5" />
                    <span>In: {format(new Date(visit.check_in_time), 'hh:mm a')}</span>
                  </div>
                  <div className="flex items-start gap-2 text-slate-600 dark:text-slate-400">
                    <MapPin className="size-3.5 mt-0.5 shrink-0" />
                    <span className="line-clamp-2 leading-tight">{visit.check_in_address}</span>
                  </div>
                </CardContent>
                <CardFooter>
                  <Button 
                    variant="default" 
                    className="w-full gap-2 font-bold" 
                    onClick={() => handleCheckOut(visit)}
                    disabled={isLocating}
                  >
                    {isLocating ? <Loader2 className="size-4 animate-spin" /> : <CheckCircle className="size-4" />}
                    📍 Check Out & Capture Location
                  </Button>
                </CardFooter>
              </Card>
            ))}
          </div>
        </div>
      )}

      <div className="space-y-4">
        <h2 className="text-lg font-bold text-slate-800 dark:text-slate-200">Visit History</h2>
        {isLoading ? (
          <PageSkeleton rows={4} />
        ) : completedVisits.length === 0 ? (
          <EmptyState
            icon={MapPin}
            title="No completed doctor visits yet"
            description="Check in when visiting a clinic or hospital to track your route and field attendance."
            action={
              <Button size="sm" onClick={() => setIsDialogOpen(true)} className="gap-1.5">
                <MapPin className="size-3.5" /> New Visit Check-In
              </Button>
            }
          />
        ) : (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {completedVisits.map((visit: any) => (
              <Card key={visit.id} className="shadow-sm">
                <CardHeader className="pb-2">
                  <div className="flex justify-between items-start">
                    <div>
                      <CardTitle className="text-base truncate" title={visit.doctor_name}>{visit.doctor_name}</CardTitle>
                      <CardDescription className="truncate" title={visit.hospital_name}>{visit.hospital_name}</CardDescription>
                    </div>
                    <Badge variant="outline" className={visit.status === 'Completed' ? 'bg-slate-100 dark:bg-slate-800' : ''}>
                      {visit.status}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="text-sm space-y-3">
                  <div className="flex items-center justify-between text-slate-600 dark:text-slate-400 border-b border-slate-100 dark:border-slate-800 pb-2">
                    <span className="font-medium text-slate-900 dark:text-slate-200">{format(new Date(visit.visit_date), 'dd MMM yyyy')}</span>
                    {visit.visit_duration != null && (
                      <span className="text-xs bg-slate-100 dark:bg-slate-800 px-2 py-1 rounded font-medium">{visit.visit_duration} mins</span>
                    )}
                  </div>
                  
                  <div className="space-y-2">
                    <div className="flex gap-2">
                      <div className="w-10 text-xs text-muted-foreground font-semibold">IN</div>
                      <div className="flex-1 text-xs">
                        <div className="font-medium text-slate-700 dark:text-slate-300">
                          {visit.check_in_time ? format(new Date(visit.check_in_time), 'hh:mm a') : 'N/A'}
                        </div>
                        <div className="text-muted-foreground line-clamp-1" title={visit.check_in_address}>{visit.check_in_address}</div>
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <div className="w-10 text-xs text-muted-foreground font-semibold">OUT</div>
                      <div className="flex-1 text-xs">
                        <div className="font-medium text-slate-700 dark:text-slate-300">
                          {visit.check_out_time ? format(new Date(visit.check_out_time), 'hh:mm a') : 'N/A'}
                        </div>
                        <div className="text-muted-foreground line-clamp-1" title={visit.check_out_address}>{visit.check_out_address}</div>
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// Ensure you export the Route as default if needed, or stick to this standard structure depending on setup
// Since we used `createFileRoute`, tanstack router expects the component property in the options.
// Also adding a tiny Badge component here just for completeness if it wasn't auto-imported
function Badge({ children, variant, className }: any) {
  return <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${className}`}>{children}</span>;
}
