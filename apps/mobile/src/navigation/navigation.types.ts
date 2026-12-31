import { NavigatorScreenParams } from '@react-navigation/native';

export type MainTabParamList = {
  Discover: undefined;
  Explore:
    | {
        districtId?: string;
        categoryCode?: string;
        search?: string;
        hasDining?: boolean;
        hasFarmStay?: boolean;
        groupVisitSuitable?: boolean;
      }
    | undefined;
  MyBookings: undefined;
  GroupsRewards: undefined;
  Profile: undefined;
};

export type RootStackParamList = {
  MainTabs: NavigatorScreenParams<MainTabParamList> | undefined;
  FarmDetails: { slug: string };
  FarmerProfile: { farmerId: string };
  BookingAuthGate: { slug: string; experienceId?: string };
  BookingFlow: { slug: string; experienceId?: string };
  BookingHold: { bookingId: string };
  BookingPass: { bookingId: string };
  BookingCancellation: { bookingId: string };
  RefundDetails: { bookingId: string };
  BookingReview: { bookingId: string };
};
