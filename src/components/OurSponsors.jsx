import React from "react";
import aws from "../assets/Sponsors/aws.png";

const SponsorLogo = ({ src, name }) => (
  <div className="w-[150px] h-[150px] md:w-[300px] md:h-[300px] relative">
    <img
      src="/previousSponsorsBox.svg"
      alt=""
      className="w-[150px] h-[150px] md:w-[300px] md:h-[300px] absolute z-[2]"
    />
    <div className="bg-white rounded-full absolute w-[125px] h-[125px] md:w-[249px] md:h-[249px] top-[13px] left-[13px] md:top-[25px] md:left-[25px] overflow-hidden flex items-center justify-center">
      {src ? (
        <img
          src={src}
          alt={name}
          className="w-[100px] h-[100px] md:w-[200px] md:h-[200px] object-contain"
        />
      ) : (
        <span className="text-black text-lg md:text-3xl font-bold">{name}</span>
      )}
    </div>
  </div>
);

const sponsors = [{ name: "Microsoft" }, { name: "AWS", src: aws }, { name: "Citrix" }];

const OurSponsors = () => (
  <section aria-labelledby="past-sponsors" className="p-6 mb-10">
    <div className="relative mx-2 my-6 md:m-10 text-4xl md:text-7xl uppercase">
      <h2 id="past-sponsors" className="p-3 md:p-10 relative text-white z-[1]">
        Past Sponsors
      </h2>
      <div aria-hidden="true" className="p-3 md:p-10 absolute inset-x-0 top-0 -translate-x-[3px] -translate-y-[3px] text-gray-500">
        Past Sponsors
      </div>
    </div>
    <div className="flex flex-wrap justify-center gap-10">
      {sponsors.map((sponsor) => (
        <SponsorLogo key={sponsor.name} {...sponsor} />
      ))}
    </div>
  </section>
);

export default OurSponsors;
