import React, { useEffect, useState } from "react";
import axios from "../utils/axiosInstance";
import Navbar from "../components/Navbar";
import Loader from "../components/Loader";

const CALeaderboard = () => {
  const [leaderboard, setLeaderboard] = useState([]);
  const [scoring, setScoring] = useState(null);
  const [status, setStatus] = useState("loading");
  useEffect(() => {
    async function fetchData() {
      try {
        const { data } = await axios.get("/ca/leaderboard", {
          params: { includeScoring: true },
          suppressErrorToast: true,
        });
        const entries = Array.isArray(data) ? data : data.entries;
        let rank = 0;
        setLeaderboard(entries.map((entry, index) => {
          if (index === 0 || entry.points !== entries[index - 1].points) rank = index + 1;
          return { ...entry, rank };
        }));
        setScoring(data.scoring ?? null);
        setStatus("loaded");
      } catch {
        setStatus("error");
      }
    }
    fetchData();
  }, []);
  return (
    <>
      <Navbar />
      <main className="bg-[#140B29] flex flex-col items-center w-full min-h-[100vh] p-4">
        <h1 className="font-bold font-mono text-4xl py-3">CA Leaderboard</h1>

        <section className="font-mono">
          <h3 className="text-xl text-lime-400 mb-2">Prizes for top CA's</h3>
          <ul>
            <li>
              1. First Rank:- <span>&#8377;5000</span>
            </li>
            <li>
              2. Second Rank:- <span>&#8377;3000</span>
            </li>
            <li>
              3. Third Rank:- <span>&#8377;2000</span>
            </li>
          </ul>
        </section>
        {scoring && (
          <ul className="font-mono mt-5" aria-label="CA referral scoring">
            <li>+{scoring.caApplicationApproval} for each approved CA application referral</li>
            <li>+{scoring.accountSignup} for each completed account signup referral</li>
            <li>+{scoring.eventRegistration} for each referred event-team registration</li>
          </ul>
        )}
        <p className="font-mono mt-5 ">
          <span className="font-bold text-l text-red-500">UNFAIR means</span>  (registering through fake emails etc) to get points will lead to <span className="font-bold text-l text-red-500">rejection of your CA position.</span>
        </p>

        {status === "loading" ? (
          <Loader />
        ) : status === "error" ? (
          <p role="alert" className="font-mono mt-4">Unable to load the CA leaderboard.</p>
        ) : leaderboard.length === 0 ? (
          <p className="font-mono mt-4">No campus ambassadors on the leaderboard yet.</p>
        ) : (
          <table className="table-auto border border-gray-300 px-6 w-full md:px-0 md:w-3/4 mt-4">
            <thead>
              <tr className="text-left font-semibold">
                <th className="px-4 py-2 border-b">Rank</th>
                <th className="px-4 py-2 border-b">Name</th>
                <th className="px-4 py-2 border-b">Institute</th>
                <th className="px-4 py-2 border-b">Points</th>
              </tr>
            </thead>
            <tbody>
              {leaderboard.map((entry, index) => {
                return (
                  <tr
                    key={index}
                    className={`${index % 2 === 0 ? "bg-[#1a0e35]" : "bg-[#160b2f]"} font-mono`}
                  >
                    <td className="px-4 py-2 border-b text-sm">{entry.rank}</td>
                    <td className="px-4 py-2 border-b text-sm">{entry.name}</td>
                    <td className="px-4 py-2 border-b text-sm">
                      {entry.institute}
                    </td>
                    <td className="px-4 py-2 border-b text-sm">
                      {entry.points}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </main >
    </>
  );
};

export default CALeaderboard;
