export interface GoogleIdentity {
  email: string;
  name?: string;
  picture?: string;
}

export interface CitizenData {
  citizenId: string;
  oldCitizenId: string;
  fullName: string;
  dateOfBirth: string;
  gender: string;
  address: string;
  issuedDate: string;
}

export interface CandidateSubmission {
  requestId: string;
  idToken: string;
  phone: string;
  citizen: CitizenData;
  consent: {
    version: string;
    acceptedAt: string;
  };
}
