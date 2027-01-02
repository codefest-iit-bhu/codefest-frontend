import React, { useState, useEffect } from "react";
import styles from "./CARegistration.module.css";
import axios from "../utils/axiosInstance";
import toast from "react-hot-toast";
import { CopyToClipboard } from "react-copy-to-clipboard";
import { useSearchParams } from "react-router-dom";

const applicationFields = {
  institute: "",
  userDescription: "",
  graduation_year: "",
  contact_number: "",
  whatsapp_number: "",
  branch: "",
  ca_brought_by: "",
};

const CARegistration = () => {
  const [searchParams] = useSearchParams();
  const inviteCode = searchParams.get("referralCode") ?? "";
  const [formData, setFormData] = useState(applicationFields);
  const [userRequest, setUserRequest] = useState(null);
  const [loadError, setLoadError] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    setUserRequest(null);
    setLoadError(false);
    axios.get("/ca/my", {
      headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
    }).then(({ data }) => {
      if (!active) return;
      const fields = Object.fromEntries(
        Object.keys(applicationFields).map((field) => [field, data[field] ?? ""])
      );
      if (!data._id) fields.ca_brought_by = inviteCode;
      setFormData(fields);
      setUserRequest(data);
    }).catch(() => {
      if (active) setLoadError(true);
    });
    return () => { active = false; };
  }, [inviteCode]);

  const saveRequest = async (e) => {
    e.preventDefault();
    if (!userRequest || saving) return;
    setSaving(true);
    const config = { headers: { Authorization: `Bearer ${localStorage.getItem("token")}` } };
    try {
      const { _id } = userRequest;
      const { ca_brought_by, ...details } = formData;
      const resubmitting = userRequest.status === "rejected";
      const { data } = _id
        ? await axios.patch(
            `/ca/${_id}`,
            resubmitting ? { ...details, status: "pending" } : details,
            config
          )
        : await axios.post("/ca", { ...details, ca_brought_by }, config);
      setUserRequest(data);
      toast.success(_id ? "Application updated" : "Request submitted successfully");
    } catch {
      // The API interceptor displays the error returned by the server.
    } finally {
      setSaving(false);
    }
  };

  if (loadError) return <p role="alert">Unable to load your CA application.</p>;
  if (!userRequest) return <p role="status">Loading your CA application…</p>;

  const { referralCode } = userRequest;
  const referralLinks = referralCode ? [
    ["CA application invite", new URL(`/ca-register?${new URLSearchParams({ referralCode })}`, window.location.origin).href],
    ["Account signup referral", new URL(`/signup?${new URLSearchParams({ referralCode })}`, window.location.origin).href],
    ["Referral code", referralCode],
  ] : [];

  return (
    <div
      className={`${styles.container} font-pixelifySans bg-[rgba(20,11,41,1)] text-white p-8 rounded-lg`}
    >
      <h1 className="text-3xl font-bold">Campus Ambassador Registration</h1>
      <p className="mt-2">Join us as a Campus Ambassador for CodeFest'25!</p>

      {/* Registration Form */}
      <form onSubmit={saveRequest} className={styles.form}>
        {/* Original Fields */}
        <div className={styles.formGroup}>
          <label htmlFor="institute" className="block text-lg font-medium">
            Institute Name
          </label>
          <input
            type="text"
            id="institute"
            name="institute"
            value={formData.institute}
            onChange={(e) =>
              setFormData({ ...formData, institute: e.target.value })
            }
            className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md text-black font-mono"
            required
          />
        </div>

        <div className={styles.formGroup}>
          <label
            htmlFor="userDescription"
            className="block text-lg font-medium"
          >
            Statement of Purpose
          </label>
          <textarea
            id="userDescription"
            name="userDescription"
            value={formData.userDescription}
            onChange={(e) =>
              setFormData({ ...formData, userDescription: e.target.value })
            }
            rows="4"
            className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md text-black font-mono"
          ></textarea>
        </div>

        {/* New Fields */}
        {[
          { label: "Graduation Year", id: "graduation_year", type: "number" },
          { label: "Contact Number", id: "contact_number", type: "tel" },
          { label: "WhatsApp Number", id: "whatsapp_number", type: "tel" },
          { label: "Branch", id: "branch", type: "text" },
          { label: "Referred By (optional)", id: "ca_brought_by", type: "text", optional: true },
        ].filter((field) => !userRequest._id || field.id !== "ca_brought_by").map((field) => (
          <div key={field.id} className={styles.formGroup}>
            <label htmlFor={field.id} className="block text-lg font-medium">
              {field.label}
            </label>
            <input
              type={field.type}
              id={field.id}
              name={field.id}
              value={formData[field.id]}
              onChange={(e) =>
                setFormData({ ...formData, [field.id]: e.target.value })
              }
              placeholder={field.id === "ca_brought_by" ? "CA referral code" : ""}
              className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md text-black font-mono"
              required={!field.optional}
            />
          </div>
        ))}

        <button
          type="submit"
          disabled={saving}
          className="mt-4 bg-brown-600 text-white px-6 py-2 rounded-lg hover:bg-vermilion"
        >
          {userRequest._id
            ? "Update Request"
            : "Submit Request"}
        </button>
      </form>

      {/* User Requests */}
      <div className={styles.requests}>
        <h2 className="mt-8 text-2xl font-semibold">Your Requests</h2>
        {userRequest._id ? (
          <div className={styles.requestList}>
            <div key={userRequest._id} className={styles.requestItem}>
              <p className="text-black font-mono">
                <strong>Status: </strong>
                <span
                  className={`
                    ${userRequest.status === "approved"
                      ? "text-green-600"
                      : userRequest.status === "rejected"
                        ? "text-red-600"
                        : "text-yellow-600"} font-mono capitalize`
                  }
                >
                  {userRequest.status}
                </span>
              </p>
              {userRequest.status === "approved" && (
                <div className="text-black font-mono">
                  {referralLinks.map(([label, value]) => (
                    <div key={label} className="mt-2">
                      <p className="font-bold">{label}</p>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="break-all py-1 px-2 border">{value}</span>
                        <CopyToClipboard text={value} onCopy={() => toast.success("Copied")}>
                          <button type="button" aria-label={`Copy ${label}`} className="cursor-pointer py-1 px-2 bg-orange-500 text-white rounded-lg">
                            Copy
                          </button>
                        </CopyToClipboard>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {userRequest.status === "rejected" && (
                <>
                  <p className="text-black font-mono">
                    <strong>Admin Message:</strong>{" "}
                    {userRequest.adminMessage || "N/A"}
                  </p>
                  <button
                    onClick={saveRequest}
                    disabled={saving}
                    className="mt-2 bg-yellow-500 font-bold text-white px-4 py-2 rounded-lg hover:bg-yellow-600"
                  >
                    Mark as Done
                  </button>
                </>
              )}
            </div>
          </div>
        ) : (
          <p className="mt-4 font-mono">You have not submitted request yet.</p>
        )}
      </div>
    </div>
  );
};

export default CARegistration;
