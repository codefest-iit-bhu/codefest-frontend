import React, { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import Navbar from "../components/Navbar";
import TeamRegistrationModal from "../components/TeamRegistrationModel.jsx";
import JoinTeamModal from "../components/JoinTeamModal.jsx";
import events from "../store/events.js";
import { useUser } from "../context/context.jsx";
import axios from "../utils/axiosInstance.js";
import { getTeamCardId } from "../utils/teamCardId.js";
import cloudLeft from "../assets/cloud-left.png";
import cloudRight from "../assets/cloud-right.png";
import ground from "../assets/bottom-part.png";
import Footer from "../components/Footer.jsx";

const deadlineFormat = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Kolkata",
});

export const Event = () => {
  const { name } = useParams();
  const event = events.find((item) => item.name === name);
  const eventId = event?.id;
  const { isAuthenticated, user } = useUser();
  const signedIn = isAuthenticated === true;
  const authPending = isAuthenticated == null && user === null;
  const [attempt, setAttempt] = useState(0);
  const [registration, setRegistration] = useState(null);
  const [modal, setModal] = useState(null);
  const [, refreshDeadline] = useState(0);
  const requestKey = JSON.stringify([
    eventId,
    user?._id,
    signedIn,
    authPending,
    attempt,
  ]);
  const current = registration?.key === requestKey ? registration : null;
  const deadline = current?.event?.deadline;
  const isOpen = current?.event?.registrations_open === true && Date.now() < deadline;

  useEffect(() => {
    setRegistration({ key: requestKey });
    setModal(null);
    if (!eventId) return;

    let active = true;
    function updateRegistration(fields) {
      if (!active) return;
      setRegistration((previous) => ({
        ...(previous?.key === requestKey && previous),
        key: requestKey,
        ...fields,
      }));
    }

    async function loadEvent() {
      try {
        const { data } = await axios.get(`/event/${eventId}`, {
          suppressErrorToast: true,
        });
        if (data?.eventId !== eventId) {
          updateRegistration({ eventStatus: "unavailable" });
          return;
        }

        const deadline = Date.parse(data.eventDeadline);
        if (!Number.isFinite(deadline) || typeof data.registrations_open !== "boolean") {
          updateRegistration({ eventStatus: "error" });
          return;
        }

        updateRegistration({ eventStatus: "ready", event: { ...data, deadline } });
      } catch (error) {
        updateRegistration({
          eventStatus: error.response?.status === 404 ? "unavailable" : "error",
        });
      }
    }

    async function loadMembership() {
      try {
        const { data } = await axios.get(`/event/is_member/${eventId}`, {
          suppressErrorToast: true,
          headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
        });

        if (data?.isMember === true && typeof data.teamName === "string") {
          updateRegistration({ membershipStatus: "member", teamName: data.teamName });
        } else if (data?.isMember === false) {
          updateRegistration({ membershipStatus: "nonmember" });
        } else {
          updateRegistration({ membershipStatus: "error" });
        }
      } catch {
        updateRegistration({ membershipStatus: "error" });
      }
    }

    loadEvent();
    if (signedIn) loadMembership();
    return () => {
      active = false;
    };
  }, [eventId, requestKey, signedIn]);

  useEffect(() => {
    if (!isOpen) return;

    let timer;
    function watchDeadline() {
      const remaining = deadline - Date.now();
      if (remaining <= 0) {
        refreshDeadline((count) => count + 1);
        return;
      }
      timer = setTimeout(watchDeadline, Math.min(remaining, 2_147_483_647));
    }

    watchDeadline();
    return () => clearTimeout(timer);
  }, [deadline, isOpen]);

  function openRegistration(type) {
    if (!signedIn) {
      window.location.href = "/login";
      return;
    }
    setModal({ key: requestKey, type });
  }

  if (!event) {
    return (
      <>
        <Navbar />
        <main className="bg-[#140C27] p-6 text-center font-mono">
          <p role="status">Event unavailable</p>
          <Link to="/events" className="text-lime-400 underline">Browse events</Link>
        </main>
        <Footer />
      </>
    );
  }

  const eventReady = current?.eventStatus === "ready";
  const membershipStatus = current?.membershipStatus;
  const canRegister =
    eventReady && isOpen && !authPending && (!signedIn || membershipStatus === "nonmember");
  const isMember = signedIn && membershipStatus === "member";
  const showJoin = canRegister && current.event.maxMembers > 1;
  const activeModal = canRegister && modal?.key === requestKey ? modal.type : null;
  const eventError = current?.eventStatus === "error";
  const membershipError = signedIn && membershipStatus === "error";
  let statusText;

  if (current?.eventStatus === "unavailable") {
    statusText = "Event unavailable";
  } else if (eventError) {
    statusText = "Unable to load event registration";
  } else if (!eventReady) {
    statusText = "Loading event registration…";
  } else if (membershipError) {
    statusText = "Unable to check team membership";
  } else if (authPending || (signedIn && !membershipStatus)) {
    statusText = "Checking team membership…";
  } else if (!isOpen) {
    statusText = "Registration Closed";
  }

  const data = {
    "Detailed Description": event.description,
    Rules: event.rules,
    Scoring: event.scoring,
    ...(event.submission && { Submission: event.submission }),
    "How to register": event.howto,
    ...(event.prizes && { Prizes: event.prizes }),
  };

  return (
    <>
      <Navbar />
      <div
        className={`flex flex-col md:flex-row items-center justify-evenly ${/firefox/i.test(navigator.userAgent) ? "bg-[#1E032C]" : "bg-[#140C27]"}`}
      >
        <div className="w-full md:w-2/3 rounded-md pt-4 backdrop-blur-[2px] px-6">
          <div className="text-center text-6xl text-lime-400">{event.name}</div>
          <div className="text-center text-lg mb-6 font-mono">{event.date}</div>

          <div className="relative mt-6 mb-6">
            <img
              src={cloudLeft}
              alt=""
              className="absolute top-0 left-0 w-40 h-auto -z-10"
            />
            <br />

            <img
              src={event.image_desk_path}
              alt=""
              className="mx-auto w-40 h-auto z-20 rounded-full"
            />
            <br />

            <img
              src={cloudRight}
              alt=""
              className="absolute bottom-0 right-0 w-40 h-auto"
            />
          </div>

          {eventReady && (
            <div className="text-2xl">
              <span className="text-lime-400">Registration Deadline:</span>{" "}
              <time className="font-mono" dateTime={current.event.eventDeadline}>
                {deadlineFormat.format(deadline)} IST
              </time>
            </div>
          )}

          <div className="flex justify-center mt-3 space-x-3">
            {statusText && (
              <span
                role="status"
                className="py-2 px-4 border border-lime-400 text-lime-400 rounded-lg font-mono text-lg"
              >
                {statusText}
              </span>
            )}
            {(eventError || (eventReady && membershipError)) && (
              <button
                className="bg-lime-600 text-white p-3 rounded-lg font-bold hover:bg-lime-700"
                onClick={() => setAttempt((count) => count + 1)}
              >
                Retry
              </button>
            )}
            {isMember && (
              <Link
                to={`/myTeams#${getTeamCardId(eventId, current.teamName)}`}
                className="bg-lime-600 text-white p-3 rounded-lg hover:bg-lime-700 transition-colors"
              >
                My Team
              </Link>
            )}
            {canRegister && (
              <button
                className="bg-lime-600 text-white p-3 font-bold rounded-lg hover:bg-lime-700 transition-colors"
                onClick={() => openRegistration("create")}
              >
                Register Now!
              </button>
            )}
            {showJoin && (
              <button
                className="bg-green-600 text-white p-3 rounded-lg font-bold hover:bg-green-700 transition-colors"
                onClick={() => openRegistration("join")}
              >
                Join Team
              </button>
            )}
            {user && user.role === "admin" && (
              <a href={`/event/teams/${event.id}`}>
                <button className="bg-blue-500 text-white p-3 rounded-lg font-bold hover:bg-green-700 transition-colors">
                  View Teams
                </button>
              </a>
            )}
          </div>
          <div className="flex justify-center items-center">
          <span className="text-lg mt-5 font-mono p-2 border-2 border-green-500 rounded-lg">
            All the information will be communicated <a href="https://discord.gg/St3q2sCn" target="_blank" className="underline text-blue-500">here</a>
          </span>
          </div>

          {event.registration_attention && (
            <div className="mt-6 text-lg font-mono flex justify-center items-center">
              <div
                dangerouslySetInnerHTML={{
                  __html: event.registration_attention,
                }}
              />
            </div>
          )}

          {
            event.unstop &&
            <div className="mt-6 text-lg font-mono font-bold text-green-500">
              <p>It is mandatory to register on <a href={event.unstop} target="_blank" className="underline text-blue-500">unstop</a> too!</p>
            </div>
          }
          <div className="mt-6 text-lg font-mono">
            <div dangerouslySetInnerHTML={{ __html: event.overview }} />
          </div>

          {Object.entries(data).map(([key, value]) => (
            <div className="mt-6 font-mono" key={key}>
              <div className="text-xl text-lime-400 mb-4"> {key} :</div>
              <div dangerouslySetInnerHTML={{ __html: value }} />
            </div>
          ))}

          <div className="mt-6 mb-6">
            <div className="text-xl text-lime-400 mb-4">Contact:</div>
            <div className="font-mono"> {event.contact} </div>
          </div>

          <div className="mt-6">
            <img src={ground} alt="" className="w-full h-auto" />
          </div>
        </div>
      </div>
      <Footer />

      {activeModal === "create" && (
        <TeamRegistrationModal
          key={requestKey}
          isOpen
          onClose={() => setModal(null)}
          event={event}
        />
      )}

      {activeModal === "join" && showJoin && (
        <JoinTeamModal key={requestKey} isOpen onClose={() => setModal(null)} />
      )}
    </>
  );
};

export default Event;
