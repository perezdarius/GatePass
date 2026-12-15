import { useEffect, useState, type FormEvent } from "react";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import { db } from "../firebase";
import { useAuth } from "../context/AuthContext";
import type { Vehicle } from "../types";
import { registerVehicleWithApplication } from "../services/vehicleService";

export function VehiclesPage() {
  const { profile } = useAuth();
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [plateNumber, setPlateNumber] = useState("");
  const [vehicleType, setVehicleType] = useState("Car");
  const [brand, setBrand] = useState("");
  const [model, setModel] = useState("");
  const [color, setColor] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [message, setMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!profile) return;
    const vehicleQuery = profile.role === "applicant" 
      ? query(collection(db, "vehicles"), where("ownerId", "==", profile.uid)) 
      : collection(db, "vehicles");
    return onSnapshot(
      vehicleQuery,
      (snap) => setVehicles(snap.docs.map((d) => d.data() as Vehicle)),
      (error) => setMessage(error.code === "permission-denied"
        ? "Database access is blocked. Firebase rules must be published before vehicle data can load."
        : "Unable to load vehicle records."),
    );
  }, [profile]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!profile) return;
    setMessage("");
    setIsSubmitting(true);

    const executeSubmission = async (documentUrls: string[] = []) => {
      try {
        const normalizedPlate = plateNumber.trim().toUpperCase();
        await registerVehicleWithApplication({
          ownerId: profile.uid,
          ownerName: profile.fullName,
          plateNumber: normalizedPlate,
          vehicleType,
          brand,
          model,
          color,
          documentUrls,
        });
        setPlateNumber("");
        setBrand("");
        setModel("");
        setColor("");
        setSelectedFile(null);
        setShowForm(false);
        setMessage("Vehicle and application submitted successfully.");
      } catch (error) {
        const firebaseError = error as { code?: string; message?: string };
        if (firebaseError.code === "permission-denied") {
          setMessage("Submission blocked by Firestore permissions. Ensure ownerId matches your user ID and rules are published.");
        } else {
          setMessage(error instanceof Error ? error.message : "Unable to submit the vehicle application.");
        }
      } finally {
        setIsSubmitting(false);
      }
    };

    if (selectedFile) {
      if (selectedFile.type === "application/pdf") {
        const reader = new FileReader();
        reader.onloadend = () => {
          const base64String = reader.result as string;
          if (base64String.length > 1048487) {
            setMessage("The selected PDF file is too large (>1MB). Please choose a smaller file.");
            setIsSubmitting(false);
            return;
          }
          executeSubmission([base64String]);
        };
        reader.onerror = () => {
          setMessage("Failed to read the document file.");
          setIsSubmitting(false);
        };
        reader.readAsDataURL(selectedFile);
      } else {
        const reader = new FileReader();
        reader.onloadend = () => {
          const img = new Image();
          img.src = reader.result as string;
          img.onload = () => {
            const canvas = window.document.createElement("canvas");
            const MAX_WIDTH = 800;
            const MAX_HEIGHT = 800;
            let width = img.width;
            let height = img.height;

            if (width > height) {
              if (width > MAX_WIDTH) {
                height *= MAX_WIDTH / width;
                width = MAX_WIDTH;
              }
            } else {
              if (height > MAX_HEIGHT) {
                width *= MAX_HEIGHT / height;
                height = MAX_HEIGHT;
              }
            }

            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext("2d");
            ctx?.drawImage(img, 0, 0, width, height);

            const compressedBase64 = canvas.toDataURL("image/jpeg", 0.7);
            if (compressedBase64.length > 1048487) {
              setMessage("The compressed image is still too large. Please select a smaller photo.");
              setIsSubmitting(false);
              return;
            }
            executeSubmission([compressedBase64]);
          };
          img.onerror = () => {
            setMessage("Failed to load image for compression.");
            setIsSubmitting(false);
          };
        };
        reader.onerror = () => {
          setMessage("Failed to read the document file.");
          setIsSubmitting(false);
        };
        reader.readAsDataURL(selectedFile);
      }
    } else {
      executeSubmission([]);
    }
  };

  return (
    <>
      <div className="heading">
        <div>
          <h2>Vehicle registration</h2>
          <p>Register and maintain vehicle records.</p>
        </div>
        {profile?.role === "applicant" && (
          <button className="btn primary" onClick={() => setShowForm((value) => !value)}>
            Register vehicle
          </button>
        )}
      </div>
      {message && <div className="auth-error" style={{ marginBottom: 12 }}>{message}</div>}
      {showForm && (
        <section className="card">
          <form onSubmit={submit} className="form-grid">
            <div className="field">
              <label>Plate number *</label>
              <input value={plateNumber} onChange={(e) => setPlateNumber(e.target.value)} required />
            </div>
            <div className="field">
              <label>Vehicle type *</label>
              <select value={vehicleType} onChange={(e) => setVehicleType(e.target.value)}>
                <option>Car</option>
                <option>Motorcycle</option>
                <option>Van</option>
                <option>Truck</option>
              </select>
            </div>
            <div className="field">
              <label>Brand *</label>
              <input value={brand} onChange={(e) => setBrand(e.target.value)} required />
            </div>
            <div className="field">
              <label>Model *</label>
              <input value={model} onChange={(e) => setModel(e.target.value)} required />
            </div>
            <div className="field">
              <label>Color *</label>
              <input value={color} onChange={(e) => setColor(e.target.value)} required />
            </div>
            <div className="field">
              <label>OR/CR or document</label>
              <input type="file" accept=".pdf,.jpg,.jpeg,.png" onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)} />
            </div>
            <div className="form-actions" style={{ gridColumn: "1/-1" }}>
              <button type="button" className="btn quiet" onClick={() => setShowForm(false)} disabled={isSubmitting}>
                Cancel
              </button>
              <button className="btn primary" disabled={isSubmitting}>
                {isSubmitting ? "Submitting..." : "Submit application"}
              </button>
            </div>
          </form>
        </section>
      )}
      <section className="card" style={{ marginTop: showForm ? 16 : 0 }}>
        {vehicles.length === 0 ? (
          <div className="empty-state">No registered vehicles.</div>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Plate</th>
                  <th>Owner</th>
                  <th>Vehicle</th>
                  <th>Color</th>
                  <th>Status</th>
                  <th>Campus</th>
                </tr>
              </thead>
              <tbody>
                {vehicles.map((vehicle) => (
                  <tr key={vehicle.vehicleId || vehicle.plateNumber}>
                    <td>{vehicle.plateNumber}</td>
                    <td>{vehicle.ownerName}</td>
                    <td>{vehicle.brand} {vehicle.model}</td>
                    <td>{vehicle.color}</td>
                    <td>{vehicle.status}</td>
                    <td>{vehicle.insideCampus ? "Inside" : "Outside"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}